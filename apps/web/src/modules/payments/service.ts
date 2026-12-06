import {
  Prisma,
  type PaymentDirection,
  type PaymentKind,
  type PaymentMethod,
  type PaymentStatus,
} from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";
import { accountingService } from "@/modules/accounting/service";
import { formatScaledDecimal, toScaledBigInt, ZERO_MONEY } from "@/modules/accounting/money";
import type {
  ApplyAdvanceInput,
  CreatePaymentInput,
  ListPaymentsQuery,
} from "./schema";

export class PaymentError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "PaymentError";
    this.status = status;
  }
}

function parseUtcDate(dateStr: string): Date {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    throw new PaymentError("Invalid date format.", 400);
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function todayUtcDate(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

function getDirectionForKind(kind: PaymentKind): PaymentDirection {
  return kind === "INVOICE_PAYMENT" || kind === "CUSTOMER_ADVANCE"
    ? "INCOMING"
    : "OUTGOING";
}

function getExpectedTransactionType(direction: PaymentDirection) {
  return direction === "INCOMING" ? "SALES_INVOICE" : "PURCHASE_BILL";
}

async function generatePaymentNumber(
  tx: Prisma.TransactionClient,
  orgId: string,
  kind: PaymentKind
): Promise<string> {
  const prefixMap: Record<PaymentKind, string> = {
    INVOICE_PAYMENT: "RCPT",
    CUSTOMER_ADVANCE: "CADV",
    BILL_PAYMENT: "PAY",
    VENDOR_ADVANCE: "VADV",
  };
  const count = await tx.payment.count({ where: { orgId, kind } });
  const seq = String(count + 1).padStart(5, "0");
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefixMap[kind]}-${seq}-${suffix}`;
}

async function resolveSystemAccounts(
  tx: Prisma.TransactionClient,
  orgId: string,
  codes: string[]
) {
  const accounts = await tx.account.findMany({
    where: { orgId, code: { in: codes }, status: "ACTIVE" },
    select: { id: true, code: true, type: true, subType: true },
  });
  const map = new Map(accounts.map((a) => [a.code, a]));
  for (const code of codes) {
    if (!map.has(code)) {
      throw new PaymentError(
        `Required system account "${code}" is missing from Chart of Accounts.`,
        500
      );
    }
  }
  return map;
}

async function resolveSettlementAccountId(
  tx: Prisma.TransactionClient,
  orgId: string,
  method: PaymentMethod,
  explicitAccountId?: string
): Promise<string> {
  if (explicitAccountId) {
    const account = await tx.account.findFirst({
      where: {
        id: explicitAccountId,
        orgId,
        status: "ACTIVE",
        type: "ASSET",
        subType: { in: ["CASH", "BANK"] },
      },
      select: { id: true },
    });
    if (!account) {
      throw new PaymentError(
        "Selected settlement account must be an active Cash or Bank account in this organization.",
        400
      );
    }
    return account.id;
  }

  const defaultCode = method === "CASH" ? "1110" : "1120";
  const account = await tx.account.findFirst({
    where: { orgId, code: defaultCode, status: "ACTIVE" },
    select: { id: true },
  });
  if (!account) {
    throw new PaymentError(
      `Default ${method === "CASH" ? "Cash (1110)" : "Bank (1120)"} account was not found.`,
      500
    );
  }
  return account.id;
}

async function applyAllocationsToTransactionsInTx(
  tx: Prisma.TransactionClient,
  ctx: TenantContext,
  params: {
    paymentId: string;
    partyId: string;
    direction: PaymentDirection;
    allocatedAt: Date;
    journalId: string | null;
    notes?: string;
    allocations: Array<{ transactionId: string; amount: number }>;
  }
): Promise<bigint> {
  const expectedType = getExpectedTransactionType(params.direction);
  let totalAllocatedScaled = ZERO_MONEY;

  for (const item of params.allocations) {
    const allocScaled = toScaledBigInt(item.amount);
    if (allocScaled <= ZERO_MONEY) {
      throw new PaymentError("Allocation amount must be greater than zero.", 400);
    }

    const doc = await tx.transaction.findFirst({
      where: { id: item.transactionId, orgId: ctx.orgId },
      select: {
        id: true,
        type: true,
        partyId: true,
        documentNumber: true,
        status: true,
        totalAmount: true,
        amountPaid: true,
        balanceDue: true,
      },
    });

    if (!doc) {
      throw new PaymentError("Referenced invoice or bill was not found.", 404);
    }
    if (doc.type !== expectedType) {
      throw new PaymentError(
        `Document ${doc.documentNumber} is not a valid ${expectedType === "SALES_INVOICE" ? "Sales Invoice" : "Purchase Bill"} for this payment direction.`,
        400
      );
    }
    if (doc.partyId !== params.partyId) {
      throw new PaymentError(
        `Document ${doc.documentNumber} belongs to a different contact.`,
        400
      );
    }
    if (doc.status !== "POSTED" && doc.status !== "PARTIAL") {
      throw new PaymentError(
        `Document ${doc.documentNumber} cannot receive payments in status ${doc.status}.`,
        409
      );
    }

    const balanceDueScaled = toScaledBigInt(doc.balanceDue.toString());
    if (allocScaled > balanceDueScaled) {
      throw new PaymentError(
        `Allocation (${formatScaledDecimal(allocScaled)}) exceeds balance due (${formatScaledDecimal(balanceDueScaled)}) on ${doc.documentNumber}.`,
        400
      );
    }

    const totalScaled = toScaledBigInt(doc.totalAmount.toString());
    const newPaidScaled = toScaledBigInt(doc.amountPaid.toString()) + allocScaled;
    const newBalanceScaled = totalScaled - newPaidScaled;
    const newStatus = newBalanceScaled === ZERO_MONEY ? "PAID" : "PARTIAL";

    await tx.transaction.update({
      where: { id: doc.id },
      data: {
        amountPaid: new Prisma.Decimal(formatScaledDecimal(newPaidScaled)),
        balanceDue: new Prisma.Decimal(formatScaledDecimal(newBalanceScaled)),
        status: newStatus,
      },
    });

    await tx.paymentAllocation.create({
      data: {
        orgId: ctx.orgId,
        paymentId: params.paymentId,
        transactionId: doc.id,
        journalId: params.journalId,
        amount: new Prisma.Decimal(formatScaledDecimal(allocScaled)),
        allocatedAt: params.allocatedAt,
        notes: params.notes ?? null,
        status: "POSTED",
        createdBy: ctx.userId,
      },
    });

    totalAllocatedScaled += allocScaled;
  }

  return totalAllocatedScaled;
}

const paymentInclude = {
  party: { select: { id: true, name: true, gstin: true } },
  settlementAccount: { select: { id: true, code: true, name: true } },
  journal: { select: { id: true, journalNumber: true, status: true } },
  allocations: {
    include: {
      transaction: {
        select: {
          id: true,
          documentNumber: true,
          type: true,
          issueDate: true,
          totalAmount: true,
          balanceDue: true,
          status: true,
        },
      },
      journal: { select: { id: true, journalNumber: true, status: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
};

type PaymentWithRelations = Prisma.PaymentGetPayload<{
  include: typeof paymentInclude;
}>;

function serializePayment(p: PaymentWithRelations) {
  return {
    id: p.id,
    paymentNumber: p.paymentNumber,
    direction: p.direction,
    kind: p.kind,
    method: p.method,
    paymentDate: p.paymentDate.toISOString().slice(0, 10),
    amount: Number(p.amount),
    allocatedAmount: Number(p.allocatedAmount),
    unallocatedAmount: Number(p.unallocatedAmount),
    referenceNumber: p.referenceNumber,
    chequeDate: p.chequeDate ? p.chequeDate.toISOString().slice(0, 10) : null,
    bankName: p.bankName,
    notes: p.notes,
    status: p.status,
    party: p.party,
    settlementAccount: p.settlementAccount,
    journal: p.journal,
    allocations: p.allocations.map((a) => ({
      id: a.id,
      transactionId: a.transactionId,
      documentNumber: a.transaction.documentNumber,
      transactionType: a.transaction.type,
      transactionDate: a.transaction.issueDate.toISOString().slice(0, 10),
      transactionTotal: Number(a.transaction.totalAmount),
      transactionBalanceDue: Number(a.transaction.balanceDue),
      transactionStatus: a.transaction.status,
      amount: Number(a.amount),
      allocatedAt: a.allocatedAt.toISOString().slice(0, 10),
      notes: a.notes,
      status: a.status,
      journal: a.journal,
    })),
  };
}

export const paymentService = {
  async list(ctx: TenantContext, query: ListPaymentsQuery) {
    assertTenantContext(ctx);
    const where: Prisma.PaymentWhereInput = { orgId: ctx.orgId };
    if (query.direction) where.direction = query.direction;
    if (query.kind) where.kind = query.kind;
    if (query.partyId) where.partyId = query.partyId;
    if (query.status !== "all") where.status = query.status as PaymentStatus;
    if (query.hasUnallocated) {
      where.unallocatedAmount = { gt: new Prisma.Decimal(0) };
      where.status = "POSTED";
    }

    const [items, total] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: paymentInclude,
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.payment.count({ where }),
    ]);

    return {
      data: items.map(serializePayment),
      total,
      meta: { page: query.page, pageSize: query.pageSize, total },
    };
  },

  async create(ctx: TenantContext, input: CreatePaymentInput) {
    assertTenantContext(ctx);
    const direction = getDirectionForKind(input.kind);
    const paymentDate = parseUtcDate(input.paymentDate);
    const chequeDate = input.chequeDate ? parseUtcDate(input.chequeDate) : null;
    const totalAmountScaled = toScaledBigInt(input.amount);

    return prisma.$transaction(
      async (tx) => {
        const party = await tx.party.findFirst({
          where: { id: input.partyId, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
          select: { id: true, name: true },
        });
        if (!party) {
          throw new PaymentError("Selected contact was not found in this organization.", 404);
        }

        const settlementAccountId = await resolveSettlementAccountId(
          tx,
          ctx.orgId,
          input.method,
          input.settlementAccountId
        );

        const sysAccs = await resolveSystemAccounts(tx, ctx.orgId, [
          "1130", // Accounts Receivable
          "1150", // Vendor Advances Paid
          "2110", // Accounts Payable
          "2120", // Customer Advances Received
        ]);

        const paymentNumber = await generatePaymentNumber(tx, ctx.orgId, input.kind);

        // Pre-create payment record so allocations & journal can reference payment.id
        const payment = await tx.payment.create({
          data: {
            orgId: ctx.orgId,
            branchId: ctx.branchId ?? null,
            partyId: party.id,
            settlementAccountId,
            paymentNumber,
            direction,
            kind: input.kind,
            method: input.method,
            paymentDate,
            amount: new Prisma.Decimal(formatScaledDecimal(totalAmountScaled)),
            allocatedAmount: new Prisma.Decimal(0),
            unallocatedAmount: new Prisma.Decimal(formatScaledDecimal(totalAmountScaled)),
            referenceNumber: input.referenceNumber?.trim() || null,
            chequeDate,
            bankName: input.bankName?.trim() || null,
            notes: input.notes?.trim() || null,
            status: "POSTED",
            createdBy: ctx.userId,
          },
        });

        const allocatedScaled = await applyAllocationsToTransactionsInTx(tx, ctx, {
          paymentId: payment.id,
          partyId: party.id,
          direction,
          allocatedAt: paymentDate,
          journalId: null,
          allocations: input.allocations,
        });

        if (allocatedScaled > totalAmountScaled) {
          throw new PaymentError("Allocated total cannot exceed payment amount.", 400);
        }

        const unallocatedScaled = totalAmountScaled - allocatedScaled;
        const totalAmtNum = Number(formatScaledDecimal(totalAmountScaled));
        const allocNum = Number(formatScaledDecimal(allocatedScaled));
        const unallocNum = Number(formatScaledDecimal(unallocatedScaled));

        const journalLines: Array<{
          accountId: string;
          partyId?: string | null;
          description: string;
          debit: number;
          credit: number;
        }> = [];

        if (direction === "INCOMING") {
          journalLines.push({
            accountId: settlementAccountId,
            description: `${paymentNumber} received (${party.name})`,
            debit: totalAmtNum,
            credit: 0,
          });
          if (allocatedScaled > ZERO_MONEY) {
            journalLines.push({
              accountId: sysAccs.get("1130")!.id,
              partyId: party.id,
              description: `AR settlement - ${paymentNumber} (${party.name})`,
              debit: 0,
              credit: allocNum,
            });
          }
          if (unallocatedScaled > ZERO_MONEY) {
            journalLines.push({
              accountId: sysAccs.get("2120")!.id,
              partyId: party.id,
              description: `Customer advance received - ${paymentNumber} (${party.name})`,
              debit: 0,
              credit: unallocNum,
            });
          }
        } else {
          if (allocatedScaled > ZERO_MONEY) {
            journalLines.push({
              accountId: sysAccs.get("2110")!.id,
              partyId: party.id,
              description: `AP settlement - ${paymentNumber} (${party.name})`,
              debit: allocNum,
              credit: 0,
            });
          }
          if (unallocatedScaled > ZERO_MONEY) {
            journalLines.push({
              accountId: sysAccs.get("1150")!.id,
              partyId: party.id,
              description: `Vendor advance paid - ${paymentNumber} (${party.name})`,
              debit: unallocNum,
              credit: 0,
            });
          }
          journalLines.push({
            accountId: settlementAccountId,
            description: `${paymentNumber} paid (${party.name})`,
            debit: 0,
            credit: totalAmtNum,
          });
        }

        const journal = await accountingService.createJournalInTx(tx, ctx, {
          entryDate: paymentDate.toISOString().slice(0, 10),
          memo: `${input.kind.replace(/_/g, " ")} ${paymentNumber} (${party.name})`,
          sourceType: input.kind,
          sourceId: payment.id,
          idempotencyKey: `PAY:${payment.id}`,
          postImmediately: true,
          lines: journalLines,
        });

        const updated = await tx.payment.update({
          where: { id: payment.id },
          data: {
            journalId: journal?.id ?? null,
            allocatedAmount: new Prisma.Decimal(formatScaledDecimal(allocatedScaled)),
            unallocatedAmount: new Prisma.Decimal(formatScaledDecimal(unallocatedScaled)),
          },
          include: paymentInclude,
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Payment",
            entityId: payment.id,
            action: "POST",
            after: {
              paymentNumber,
              kind: input.kind,
              amount: totalAmtNum,
              allocatedAmount: allocNum,
              unallocatedAmount: unallocNum,
              journalId: journal?.id,
            },
          },
        });

        return serializePayment(updated);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },

  async applyAdvance(ctx: TenantContext, paymentId: string, input: ApplyAdvanceInput) {
    assertTenantContext(ctx);
    const allocatedAt = input.allocationDate
      ? parseUtcDate(input.allocationDate)
      : todayUtcDate();

    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: paymentId, orgId: ctx.orgId },
          include: { party: { select: { id: true, name: true } } },
        });

        if (!payment) {
          throw new PaymentError("Payment or advance record not found.", 404);
        }
        if (payment.status !== "POSTED") {
          throw new PaymentError("Only POSTED advances/payments can be allocated.", 409);
        }

        const availableScaled = toScaledBigInt(payment.unallocatedAmount.toString());
        if (availableScaled <= ZERO_MONEY) {
          throw new PaymentError("This payment has no unallocated balance remaining.", 409);
        }

        let requestedScaled = ZERO_MONEY;
        for (const item of input.allocations) {
          requestedScaled += toScaledBigInt(item.amount);
        }
        if (requestedScaled > availableScaled) {
          throw new PaymentError(
            `Requested allocation (${formatScaledDecimal(requestedScaled)}) exceeds available unallocated balance (${formatScaledDecimal(availableScaled)}).`,
            400
          );
        }

        const sysAccs = await resolveSystemAccounts(tx, ctx.orgId, [
          "1130", // Accounts Receivable
          "1150", // Vendor Advances Paid
          "2110", // Accounts Payable
          "2120", // Customer Advances Received
        ]);

        const applyAmtNum = Number(formatScaledDecimal(requestedScaled));
        const isIncoming = payment.direction === "INCOMING";

        const journal = await accountingService.createJournalInTx(tx, ctx, {
          entryDate: allocatedAt.toISOString().slice(0, 10),
          memo: `Advance allocation from ${payment.paymentNumber} (${payment.party.name})`,
          sourceType: "ADVANCE_ALLOCATION",
          sourceId: payment.id,
          postImmediately: true,
          lines: isIncoming
            ? [
                {
                  accountId: sysAccs.get("2120")!.id,
                  partyId: payment.partyId,
                  description: `Apply customer advance - ${payment.paymentNumber}`,
                  debit: applyAmtNum,
                  credit: 0,
                },
                {
                  accountId: sysAccs.get("1130")!.id,
                  partyId: payment.partyId,
                  description: `Settle AR from advance - ${payment.paymentNumber}`,
                  debit: 0,
                  credit: applyAmtNum,
                },
              ]
            : [
                {
                  accountId: sysAccs.get("2110")!.id,
                  partyId: payment.partyId,
                  description: `Settle AP from advance - ${payment.paymentNumber}`,
                  debit: applyAmtNum,
                  credit: 0,
                },
                {
                  accountId: sysAccs.get("1150")!.id,
                  partyId: payment.partyId,
                  description: `Apply vendor advance - ${payment.paymentNumber}`,
                  debit: 0,
                  credit: applyAmtNum,
                },
              ],
        });

        await applyAllocationsToTransactionsInTx(tx, ctx, {
          paymentId: payment.id,
          partyId: payment.partyId,
          direction: payment.direction,
          allocatedAt,
          journalId: journal?.id ?? null,
          notes: input.notes?.trim() || `Applied from ${payment.paymentNumber}`,
          allocations: input.allocations,
        });

        const newAllocatedScaled =
          toScaledBigInt(payment.allocatedAmount.toString()) + requestedScaled;
        const newUnallocatedScaled = availableScaled - requestedScaled;

        const updated = await tx.payment.update({
          where: { id: payment.id },
          data: {
            allocatedAmount: new Prisma.Decimal(formatScaledDecimal(newAllocatedScaled)),
            unallocatedAmount: new Prisma.Decimal(formatScaledDecimal(newUnallocatedScaled)),
          },
          include: paymentInclude,
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Payment",
            entityId: payment.id,
            action: "UPDATE",
            after: {
              event: "ADVANCE_APPLIED",
              appliedAmount: applyAmtNum,
              allocationJournalId: journal?.id,
              unallocatedRemaining: Number(formatScaledDecimal(newUnallocatedScaled)),
            },
          },
        });

        return serializePayment(updated);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },

  async voidPayment(ctx: TenantContext, paymentId: string) {
    assertTenantContext(ctx);
    return prisma.$transaction(
      async (tx) => {
        const payment = await tx.payment.findFirst({
          where: { id: paymentId, orgId: ctx.orgId },
          include: {
            allocations: {
              where: { status: "POSTED" },
            },
          },
        });

        if (!payment) {
          throw new PaymentError("Payment record not found.", 404);
        }
        if (payment.status === "VOID") {
          throw new PaymentError("Payment is already voided.", 409);
        }

        const allocationJournalIds = new Set<string>();

        for (const alloc of payment.allocations) {
          const doc = await tx.transaction.findFirst({
            where: { id: alloc.transactionId, orgId: ctx.orgId },
            select: { id: true, totalAmount: true, amountPaid: true, status: true },
          });

          if (doc && doc.status !== "VOID") {
            const allocScaled = toScaledBigInt(alloc.amount.toString());
            const currentPaidScaled = toScaledBigInt(doc.amountPaid.toString());
            const totalScaled = toScaledBigInt(doc.totalAmount.toString());
            const newPaidScaled =
              currentPaidScaled > allocScaled ? currentPaidScaled - allocScaled : ZERO_MONEY;
            const newBalanceScaled = totalScaled - newPaidScaled;
            const restoredStatus =
              newPaidScaled === ZERO_MONEY ? "POSTED" : "PARTIAL";

            await tx.transaction.update({
              where: { id: doc.id },
              data: {
                amountPaid: new Prisma.Decimal(formatScaledDecimal(newPaidScaled)),
                balanceDue: new Prisma.Decimal(formatScaledDecimal(newBalanceScaled)),
                status: restoredStatus,
              },
            });
          }

          await tx.paymentAllocation.update({
            where: { id: alloc.id },
            data: { status: "VOID" },
          });

          if (alloc.journalId) {
            allocationJournalIds.add(alloc.journalId);
          }
        }

        for (const jId of allocationJournalIds) {
          await accountingService.reverseJournalInTx(
            tx,
            ctx,
            jId,
            `Voided advance allocation from ${payment.paymentNumber}`
          );
        }

        if (payment.journalId) {
          await accountingService.reverseJournalInTx(
            tx,
            ctx,
            payment.journalId,
            `Voided ${payment.paymentNumber}`
          );
        }

        const voided = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "VOID",
            allocatedAmount: new Prisma.Decimal(0),
            unallocatedAmount: new Prisma.Decimal(0),
          },
          include: paymentInclude,
        });

        await tx.auditLog.create({
          data: {
            orgId: ctx.orgId,
            userId: ctx.userId,
            entityType: "Payment",
            entityId: payment.id,
            action: "REVERSE",
            before: { status: payment.status },
            after: { status: "VOID", paymentNumber: payment.paymentNumber },
          },
        });

        return serializePayment(voided);
      },
      { maxWait: 10000, timeout: 20000 }
    );
  },
};
