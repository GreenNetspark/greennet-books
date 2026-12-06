import { Prisma, type TransactionStatus, type TransactionType } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";
import { accountingService } from "@/modules/accounting/service";
import { applyStockMovementInTx, inventoryService } from "@/modules/inventory/service";
import { calculateGstLine, isInterStateSupply } from "@/modules/gst/calculator";
import type { CreateTransactionInput, ListTransactionsQuery } from "./schema";

export class TransactionError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "TransactionError";
    this.status = status;
  }
}

function parseUtcDate(dateStr: string): Date {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    throw new TransactionError("Invalid date.", 400);
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

async function generateDocumentNumber(
  tx: Prisma.TransactionClient,
  orgId: string,
  type: TransactionType
): Promise<string> {
  const prefixMap: Record<TransactionType, string> = {
    SALES_INVOICE: "INV",
    PURCHASE_BILL: "BILL",
    CREDIT_NOTE: "CN",
    DEBIT_NOTE: "DN",
  };
  const count = await tx.transaction.count({ where: { orgId, type } });
  const seq = String(count + 1).padStart(5, "0");
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefixMap[type]}-${seq}-${suffix}`;
}

async function resolveSystemAccountMap(
  tx: Prisma.TransactionClient,
  orgId: string,
  codes: string[]
) {
  const accounts = await tx.account.findMany({
    where: { orgId, code: { in: codes }, status: "ACTIVE" },
    select: { id: true, code: true },
  });
  const map = new Map(accounts.map((a) => [a.code, a.id]));
  for (const code of codes) {
    if (!map.has(code)) {
      throw new TransactionError(
        `Required system account "${code}" is missing in Chart of Accounts.`,
        500
      );
    }
  }
  return map;
}

async function postTransactionEffectsInTx(
  tx: Prisma.TransactionClient,
  ctx: TenantContext,
  transactionId: string
) {
  const doc = await tx.transaction.findFirst({
    where: { id: transactionId, orgId: ctx.orgId },
    include: {
      party: { select: { id: true, name: true } },
      lines: {
        include: {
          product: { select: { id: true, name: true, trackInventory: true, defaultUnitId: true } },
        },
      },
    },
  });

  if (!doc) throw new TransactionError("Transaction not found.", 404);
  if (doc.status !== "DRAFT") {
    throw new TransactionError(`Only DRAFT documents can be posted (current: ${doc.status}).`, 409);
  }

  const isSalesInvoice = doc.type === "SALES_INVOICE";
  const isPurchaseBill = doc.type === "PURCHASE_BILL";
  const isCreditNote = doc.type === "CREDIT_NOTE";
  const isDebitNote = doc.type === "DEBIT_NOTE";

  const isSales = isSalesInvoice || isCreditNote;
  const isPurchase = isPurchaseBill || isDebitNote;

  if (!isSales && !isPurchase) {
    throw new TransactionError(`Posting for ${doc.type} is not enabled yet.`, 400);
  }

  // Ensure a warehouse exists when any line tracks inventory
  const hasTrackedProduct = doc.lines.some((l) => l.product?.trackInventory);
  let warehouseId = doc.warehouseId;
  if (hasTrackedProduct && !warehouseId) {
    const defaultWh = await tx.warehouse.findFirst({
      where: { orgId: ctx.orgId, status: "ACTIVE" },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    if (!defaultWh) {
      throw new TransactionError("No active warehouse found for inventory movement.", 400);
    }
    warehouseId = defaultWh.id;
  }

  let totalCogs = 0;
  let inventoryPurchaseSubtotal = 0;
  let expensePurchaseSubtotal = 0;

  for (const line of doc.lines) {
    const qty = Number(line.quantity);
    const taxable = Number(line.taxableAmount);

    if (line.product?.trackInventory && warehouseId) {
      if (isSalesInvoice) {
        // Sales Invoice: stock OUT, record COGS
        const res = await applyStockMovementInTx(tx, ctx, {
          warehouseId,
          productId: line.product.id,
          unitId: line.unitId ?? line.product.defaultUnitId,
          partyId: doc.partyId,
          movementType: "SALE_OUT",
          quantity: qty,
          sourceType: "SALES_INVOICE",
          sourceId: doc.id,
          notes: `${doc.documentNumber} - ${doc.party.name}`,
          movementDate: doc.issueDate,
        });
        totalCogs += qty * res.effectiveUnitCost;
      } else if (isCreditNote) {
        // Credit Note: stock IN (return from customer), reverse COGS
        const res = await applyStockMovementInTx(tx, ctx, {
          warehouseId,
          productId: line.product.id,
          unitId: line.unitId ?? line.product.defaultUnitId,
          partyId: doc.partyId,
          movementType: "RETURN_IN",
          quantity: qty,
          sourceType: "CREDIT_NOTE",
          sourceId: doc.id,
          notes: `${doc.documentNumber} - ${doc.party.name}`,
          movementDate: doc.issueDate,
        });
        totalCogs += qty * res.effectiveUnitCost;
      } else if (isPurchaseBill) {
        // Purchase Bill: stock IN, record inventory
        const unitCost = qty > 0 ? taxable / qty : 0;
        await applyStockMovementInTx(tx, ctx, {
          warehouseId,
          productId: line.product.id,
          unitId: line.unitId ?? line.product.defaultUnitId,
          partyId: doc.partyId,
          movementType: "PURCHASE_IN",
          quantity: qty,
          unitCost,
          sourceType: "PURCHASE_BILL",
          sourceId: doc.id,
          notes: `${doc.documentNumber} - ${doc.party.name}`,
          movementDate: doc.issueDate,
        });
        inventoryPurchaseSubtotal += taxable;
      } else if (isDebitNote) {
        // Debit Note: stock OUT (return to vendor), reverse inventory
        const unitCost = qty > 0 ? taxable / qty : 0;
        await applyStockMovementInTx(tx, ctx, {
          warehouseId,
          productId: line.product.id,
          unitId: line.unitId ?? line.product.defaultUnitId,
          partyId: doc.partyId,
          movementType: "RETURN_OUT",
          quantity: qty,
          unitCost,
          sourceType: "DEBIT_NOTE",
          sourceId: doc.id,
          notes: `${doc.documentNumber} - ${doc.party.name}`,
          movementDate: doc.issueDate,
        });
        inventoryPurchaseSubtotal += taxable;
      }
    } else if (isPurchaseBill || isDebitNote) {
      expensePurchaseSubtotal += taxable;
    }
  }

  const accMap = await resolveSystemAccountMap(tx, ctx.orgId, [
    "1130", // Accounts Receivable
    "2110", // Accounts Payable
    "1160", // Inventory
    "1180", // GST ITC
    "2140", // GST Payable
    "4100", // Sales Revenue
    "5100", // COGS
    "5110", // Purchase Expenses
  ]);

  const subtotal = Number(doc.subtotal);
  const taxTotal = Number(doc.taxTotal);
  const totalAmount = Number(doc.totalAmount);

  const journalLines: Array<{
    accountId: string;
    partyId?: string | null;
    description: string;
    debit: number;
    credit: number;
  }> = [];

  if (isSalesInvoice) {
    // Sales Invoice: DR Receivable, CR Revenue + GST + COGS/Inventory
    journalLines.push({
      accountId: accMap.get("1130")!,
      partyId: doc.partyId,
      description: `Receivable - ${doc.documentNumber} (${doc.party.name})`,
      debit: totalAmount,
      credit: 0,
    });
    journalLines.push({
      accountId: accMap.get("4100")!,
      description: `Sales Revenue - ${doc.documentNumber}`,
      debit: 0,
      credit: subtotal,
    });
    if (taxTotal > 0) {
      journalLines.push({
        accountId: accMap.get("2140")!,
        description: `Output GST - ${doc.documentNumber}`,
        debit: 0,
        credit: taxTotal,
      });
    }
    if (totalCogs > 0.0001) {
      const roundedCogs = Number(totalCogs.toFixed(4));
      journalLines.push({
        accountId: accMap.get("5100")!,
        description: `COGS - ${doc.documentNumber}`,
        debit: roundedCogs,
        credit: 0,
      });
      journalLines.push({
        accountId: accMap.get("1160")!,
        description: `Inventory reduction - ${doc.documentNumber}`,
        debit: 0,
        credit: roundedCogs,
      });
    }
  } else if (isCreditNote) {
    // Credit Note (Sales Return): CR Receivable, DR Revenue + GST + Inventory/COGS
    journalLines.push({
      accountId: accMap.get("1130")!,
      partyId: doc.partyId,
      description: `Receivable reversal - ${doc.documentNumber} (${doc.party.name})`,
      debit: 0,
      credit: totalAmount,
    });
    journalLines.push({
      accountId: accMap.get("4100")!,
      description: `Sales Revenue reversal - ${doc.documentNumber}`,
      debit: subtotal,
      credit: 0,
    });
    if (taxTotal > 0) {
      journalLines.push({
        accountId: accMap.get("2140")!,
        description: `Output GST reversal - ${doc.documentNumber}`,
        debit: taxTotal,
        credit: 0,
      });
    }
    if (totalCogs > 0.0001) {
      const roundedCogs = Number(totalCogs.toFixed(4));
      // Stock returned: DR Inventory, CR COGS
      journalLines.push({
        accountId: accMap.get("1160")!,
        description: `Inventory returned - ${doc.documentNumber}`,
        debit: roundedCogs,
        credit: 0,
      });
      journalLines.push({
        accountId: accMap.get("5100")!,
        description: `COGS reversal - ${doc.documentNumber}`,
        debit: 0,
        credit: roundedCogs,
      });
    }
  } else if (isPurchaseBill) {
    // Purchase Bill: DR Inventory/Expense + ITC, CR Payable
    if (inventoryPurchaseSubtotal > 0.0001) {
      journalLines.push({
        accountId: accMap.get("1160")!,
        description: `Inventory purchase - ${doc.documentNumber}`,
        debit: Number(inventoryPurchaseSubtotal.toFixed(4)),
        credit: 0,
      });
    }
    if (expensePurchaseSubtotal > 0.0001) {
      journalLines.push({
        accountId: accMap.get("5110")!,
        description: `Purchase expense - ${doc.documentNumber}`,
        debit: Number(expensePurchaseSubtotal.toFixed(4)),
        credit: 0,
      });
    }
    if (taxTotal > 0) {
      journalLines.push({
        accountId: accMap.get("1180")!,
        description: `Input Tax Credit (GST) - ${doc.documentNumber}`,
        debit: taxTotal,
        credit: 0,
      });
    }
    journalLines.push({
      accountId: accMap.get("2110")!,
      partyId: doc.partyId,
      description: `Payable - ${doc.documentNumber} (${doc.party.name})`,
      debit: 0,
      credit: totalAmount,
    });
  } else if (isDebitNote) {
    // Debit Note (Purchase Return): DR Payable, CR Inventory/Expense + ITC
    if (inventoryPurchaseSubtotal > 0.0001) {
      journalLines.push({
        accountId: accMap.get("1160")!,
        description: `Inventory return - ${doc.documentNumber}`,
        debit: 0,
        credit: Number(inventoryPurchaseSubtotal.toFixed(4)),
      });
    }
    if (expensePurchaseSubtotal > 0.0001) {
      journalLines.push({
        accountId: accMap.get("5110")!,
        description: `Purchase expense reversal - ${doc.documentNumber}`,
        debit: 0,
        credit: Number(expensePurchaseSubtotal.toFixed(4)),
      });
    }
    if (taxTotal > 0) {
      journalLines.push({
        accountId: accMap.get("1180")!,
        description: `Input Tax Credit reversal - ${doc.documentNumber}`,
        debit: 0,
        credit: taxTotal,
      });
    }
    journalLines.push({
      accountId: accMap.get("2110")!,
      partyId: doc.partyId,
      description: `Payable reversal - ${doc.documentNumber} (${doc.party.name})`,
      debit: totalAmount,
      credit: 0,
    });
  }

  const typeLabel = isSalesInvoice
    ? "Sales Invoice"
    : isCreditNote
    ? "Credit Note"
    : isPurchaseBill
    ? "Purchase Bill"
    : "Debit Note";

  const journal = await accountingService.createJournalInTx(tx, ctx, {
    entryDate: doc.issueDate.toISOString().slice(0, 10),
    memo: `${typeLabel} ${doc.documentNumber} (${doc.party.name})`,
    sourceType: doc.type,
    sourceId: doc.id,
    idempotencyKey: `TX:${doc.id}`,
    postImmediately: true,
    lines: journalLines,
  });

  const postedDoc = await tx.transaction.update({
    where: { id: doc.id },
    data: {
      warehouseId,
      journalId: journal?.id ?? null,
      status: "POSTED",
      postedBy: ctx.userId,
      postedAt: new Date(),
    },
    include: {
      party: { select: { id: true, name: true, gstin: true } },
      warehouse: { select: { id: true, name: true, code: true } },
      journal: { select: { id: true, journalNumber: true, status: true } },
      lines: {
        include: {
          product: { select: { id: true, name: true } },
          unit: { select: { id: true, abbreviation: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  await tx.auditLog.create({
    data: {
      orgId: ctx.orgId,
      userId: ctx.userId,
      entityType: "Transaction",
      entityId: doc.id,
      action: "POST",
      after: {
        documentNumber: doc.documentNumber,
        type: doc.type,
        totalAmount,
        journalId: journal?.id,
      },
    },
  });

  return postedDoc;
}

function serializeTransaction(
  t: Awaited<ReturnType<typeof postTransactionEffectsInTx>>
) {
  return {
    id: t.id,
    type: t.type,
    documentNumber: t.documentNumber,
    issueDate: t.issueDate.toISOString().slice(0, 10),
    dueDate: t.dueDate ? t.dueDate.toISOString().slice(0, 10) : null,
    placeOfSupply: t.placeOfSupply,
    isInterState: t.isInterState,
    status: t.status,
    subtotal: Number(t.subtotal),
    cgstTotal: Number(t.cgstTotal),
    sgstTotal: Number(t.sgstTotal),
    igstTotal: Number(t.igstTotal),
    taxTotal: Number(t.taxTotal),
    totalAmount: Number(t.totalAmount),
    amountPaid: Number(t.amountPaid),
    balanceDue: Number(t.balanceDue),
    notes: t.notes,
    party: t.party,
    warehouse: t.warehouse,
    journal: t.journal,
    lines: t.lines.map((l) => ({
      id: l.id,
      productId: l.productId,
      productName: l.product?.name ?? null,
      unitAbbreviation: l.unit?.abbreviation ?? null,
      description: l.description,
      hsnSacCode: l.hsnSacCode,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice),
      discountAmount: Number(l.discountAmount),
      taxableAmount: Number(l.taxableAmount),
      gstRate: Number(l.gstRate),
      cgstAmount: Number(l.cgstAmount),
      sgstAmount: Number(l.sgstAmount),
      igstAmount: Number(l.igstAmount),
      lineTotal: Number(l.lineTotal),
    })),
  };
}

export const transactionService = {
  async list(ctx: TenantContext, query: ListTransactionsQuery) {
    assertTenantContext(ctx);
    const where: Prisma.TransactionWhereInput = { orgId: ctx.orgId };
    if (query.type) where.type = query.type;
    if (query.status !== "all") where.status = query.status as TransactionStatus;
    if (query.partyId) where.partyId = query.partyId;

    const [items, total] = await Promise.all([
      prisma.transaction.findMany({
        where,
        include: {
          party: { select: { id: true, name: true, gstin: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          journal: { select: { id: true, journalNumber: true, status: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true } },
              unit: { select: { id: true, abbreviation: true } },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.transaction.count({ where }),
    ]);

    return {
      data: items.map(serializeTransaction),
      total,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  },

  async create(ctx: TenantContext, input: CreateTransactionInput) {
    assertTenantContext(ctx);
    await inventoryService.ensureDefaultWarehouse(ctx);

    const issueDate = parseUtcDate(input.issueDate);
    const dueDate = input.dueDate ? parseUtcDate(input.dueDate) : null;

    return prisma.$transaction(
      async (tx) => {
        const [org, party] = await Promise.all([
          tx.organization.findUnique({
            where: { id: ctx.orgId },
            select: { stateName: true },
          }),
          tx.party.findFirst({
            where: { id: input.partyId, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
            select: { id: true },
          }),
        ]);

        if (!party) {
          throw new TransactionError("Selected customer or vendor was not found.", 404);
        }

        const interState = isInterStateSupply(org?.stateName, input.placeOfSupply);

        // Validate referenced products belong to org
        const productIds = [
          ...new Set(input.lines.map((l) => l.productId).filter((id): id is string => Boolean(id))),
        ];
        const products =
          productIds.length > 0
            ? await tx.product.findMany({
                where: { orgId: ctx.orgId, id: { in: productIds }, status: "ACTIVE" },
                select: { id: true, defaultUnitId: true, hsnSacCode: true },
              })
            : [];
        if (products.length !== productIds.length) {
          throw new TransactionError("One or more selected items are invalid or inactive.", 400);
        }
        const productMap = new Map(products.map((p) => [p.id, p]));

        let subtotal = 0;
        let cgstTotal = 0;
        let sgstTotal = 0;
        let igstTotal = 0;
        let taxTotal = 0;
        let totalAmount = 0;

        const computedLines = input.lines.map((line) => {
          const calc = calculateGstLine(
            {
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              discountAmount: line.discountAmount,
              gstRate: line.gstRate,
            },
            interState
          );
          subtotal += calc.taxableAmount;
          cgstTotal += calc.cgstAmount;
          sgstTotal += calc.sgstAmount;
          igstTotal += calc.igstAmount;
          taxTotal += calc.taxAmount;
          totalAmount += calc.lineTotal;

          const prod = line.productId ? productMap.get(line.productId) : undefined;
          return {
            productId: line.productId ?? null,
            unitId: line.unitId ?? prod?.defaultUnitId ?? null,
            accountId: line.accountId ?? null,
            description: line.description,
            hsnSacCode: line.hsnSacCode ?? prod?.hsnSacCode ?? null,
            quantity: new Prisma.Decimal(line.quantity.toFixed(4)),
            unitPrice: new Prisma.Decimal(line.unitPrice.toFixed(4)),
            discountAmount: new Prisma.Decimal((line.discountAmount ?? 0).toFixed(4)),
            taxableAmount: new Prisma.Decimal(calc.taxableAmount.toFixed(4)),
            gstRate: new Prisma.Decimal(line.gstRate.toFixed(2)),
            cgstAmount: new Prisma.Decimal(calc.cgstAmount.toFixed(4)),
            sgstAmount: new Prisma.Decimal(calc.sgstAmount.toFixed(4)),
            igstAmount: new Prisma.Decimal(calc.igstAmount.toFixed(4)),
            lineTotal: new Prisma.Decimal(calc.lineTotal.toFixed(4)),
          };
        });

        const documentNumber = await generateDocumentNumber(tx, ctx.orgId, input.type);

        const draft = await tx.transaction.create({
          data: {
            orgId: ctx.orgId,
            branchId: ctx.branchId ?? null,
            partyId: input.partyId,
            warehouseId: input.warehouseId ?? null,
            type: input.type,
            documentNumber,
            issueDate,
            dueDate,
            placeOfSupply: input.placeOfSupply,
            isInterState: interState,
            status: "DRAFT",
            subtotal: new Prisma.Decimal(subtotal.toFixed(4)),
            cgstTotal: new Prisma.Decimal(cgstTotal.toFixed(4)),
            sgstTotal: new Prisma.Decimal(sgstTotal.toFixed(4)),
            igstTotal: new Prisma.Decimal(igstTotal.toFixed(4)),
            taxTotal: new Prisma.Decimal(taxTotal.toFixed(4)),
            totalAmount: new Prisma.Decimal(totalAmount.toFixed(4)),
            amountPaid: new Prisma.Decimal(0),
            balanceDue: new Prisma.Decimal(totalAmount.toFixed(4)),
            notes: input.notes ?? null,
            createdBy: ctx.userId,
            lines: { create: computedLines },
          },
          include: {
            party: { select: { id: true, name: true, gstin: true } },
            warehouse: { select: { id: true, name: true, code: true } },
            journal: { select: { id: true, journalNumber: true, status: true } },
            lines: {
              include: {
                product: { select: { id: true, name: true } },
                unit: { select: { id: true, abbreviation: true } },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Transaction",
            entityId: draft.id,
            action: "CREATE",
            after: { documentNumber, type: input.type, totalAmount, status: "DRAFT" },
          },
        });

        if (input.postImmediately) {
          const posted = await postTransactionEffectsInTx(tx, ctx, draft.id);
          return serializeTransaction(posted);
        }

        return serializeTransaction(draft);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },

  async postDraft(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.$transaction(
      async (tx) => {
        const posted = await postTransactionEffectsInTx(tx, ctx, id);
        return serializeTransaction(posted);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },

  async voidTransaction(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.$transaction(
      async (tx) => {
        const doc = await tx.transaction.findFirst({
          where: { id, orgId: ctx.orgId },
          include: { lines: true },
        });
        if (!doc) throw new TransactionError("Transaction not found.", 404);
        if (doc.status === "VOID") throw new TransactionError("Document is already voided.", 409);
        if (Number(doc.amountPaid) > 0) {
          throw new TransactionError(
            "Cannot void a transaction that already has payments/allocations applied.",
            409
          );
        }

        if (doc.status === "POSTED") {
          // Reverse stock movements linked to this document
          const movements = await tx.stockMovement.findMany({
            where: { orgId: ctx.orgId, sourceType: doc.type, sourceId: doc.id },
          });

          for (const m of movements) {
            const qtyAbs = Math.abs(Number(m.quantityDelta));
            const isOut = Number(m.quantityDelta) < 0;
            await applyStockMovementInTx(tx, ctx, {
              warehouseId: m.warehouseId,
              productId: m.productId,
              unitId: m.unitId,
              partyId: m.partyId,
              movementType: isOut ? "RETURN_IN" : "RETURN_OUT",
              quantity: qtyAbs,
              unitCost: Number(m.unitCost),
              sourceType: "VOID_REVERSAL",
              sourceId: doc.id,
              notes: `Void ${doc.documentNumber}`,
              movementDate: new Date(),
            });
          }

          if (doc.journalId) {
            await accountingService.reverseJournalInTx(
              tx,
              ctx,
              doc.journalId,
              `Voided ${doc.documentNumber}`
            );
          }
        }

        const voided = await tx.transaction.update({
          where: { id: doc.id },
          data: { status: "VOID", balanceDue: new Prisma.Decimal(0) },
          include: {
            party: { select: { id: true, name: true, gstin: true } },
            warehouse: { select: { id: true, name: true, code: true } },
            journal: { select: { id: true, journalNumber: true, status: true } },
            lines: {
              include: {
                product: { select: { id: true, name: true } },
                unit: { select: { id: true, abbreviation: true } },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Transaction",
            entityId: doc.id,
            action: "REVERSE",
            before: { status: doc.status },
            after: { status: "VOID" },
          },
        });

        return serializeTransaction(voided);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },
};
