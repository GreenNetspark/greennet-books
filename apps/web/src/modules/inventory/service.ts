import { Prisma, type StockMovementType } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";
import { formatScaledDecimal, toScaledBigInt, ZERO_MONEY } from "@/modules/accounting/money";
import type {
  CreateWarehouseInput,
  RecordStockMovementInput,
  TransferStockInput,
} from "./schema";

export class InventoryError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "InventoryError";
    this.status = status;
  }
}

const INBOUND_MOVEMENT_TYPES = new Set<StockMovementType>([
  "OPENING",
  "PURCHASE_IN",
  "ADJUSTMENT_IN",
  "TRANSFER_IN",
  "RETURN_IN",
]);

export interface ApplyStockMovementParams {
  warehouseId: string;
  productId: string;
  unitId?: string;
  partyId?: string | null;
  movementType: StockMovementType;
  quantity: number;
  unitCost?: number;
  batchNumber?: string | null;
  sourceType: string;
  sourceId?: string | null;
  notes?: string | null;
  movementDate: Date;
}

/**
 * Reusable transactional stock posting helper for Manual Adjustments, Transfers,
 * Purchase Bills, Sales Invoices, and FarmerOne Produce Receipts/Sales.
 */
export async function applyStockMovementInTx(
  tx: Prisma.TransactionClient,
  ctx: TenantContext,
  params: ApplyStockMovementParams
) {
  assertTenantContext(ctx);

  const qtyScaled = toScaledBigInt(params.quantity);
  if (qtyScaled <= ZERO_MONEY) {
    throw new InventoryError("Quantity must be greater than zero.", 400);
  }

  const [warehouse, product] = await Promise.all([
    tx.warehouse.findFirst({
      where: { id: params.warehouseId, orgId: ctx.orgId, status: "ACTIVE" },
    }),
    tx.product.findFirst({
      where: { id: params.productId, orgId: ctx.orgId, status: "ACTIVE" },
      include: { defaultUnit: { select: { id: true } } },
    }),
  ]);

  if (!warehouse) {
    throw new InventoryError("Warehouse not found or inactive.", 404);
  }
  if (!product) {
    throw new InventoryError("Item not found or inactive.", 404);
  }
  if (!product.trackInventory) {
    throw new InventoryError(`Inventory tracking is disabled for "${product.name}".`, 400);
  }

  const unitId = params.unitId ?? product.defaultUnitId;
  const isInbound = INBOUND_MOVEMENT_TYPES.has(params.movementType);

  const existingBalance = await tx.inventoryBalance.findUnique({
    where: {
      orgId_warehouseId_productId: {
        orgId: ctx.orgId,
        warehouseId: warehouse.id,
        productId: product.id,
      },
    },
  });

  const oldQtyScaled = existingBalance
    ? toScaledBigInt(existingBalance.quantityOnHand.toString())
    : ZERO_MONEY;
  const oldAvgCostNum = existingBalance ? Number(existingBalance.averageCost) : 0;

  let newQtyScaled: bigint;
  let effectiveUnitCost: number;
  let newAvgCost: number;

  if (isInbound) {
    newQtyScaled = oldQtyScaled + qtyScaled;
    effectiveUnitCost = params.unitCost ?? Number(product.purchasePrice ?? oldAvgCostNum);
    const oldVal = (Number(formatScaledDecimal(oldQtyScaled)) * oldAvgCostNum);
    const inVal = params.quantity * effectiveUnitCost;
    const newQtyNum = Number(formatScaledDecimal(newQtyScaled));
    newAvgCost = newQtyNum > 0 ? (oldVal + inVal) / newQtyNum : effectiveUnitCost;
  } else {
    if (oldQtyScaled < qtyScaled) {
      throw new InventoryError(
        `Insufficient stock for "${product.name}" in "${warehouse.name}". Available: ${formatScaledDecimal(oldQtyScaled)}.`,
        409
      );
    }
    newQtyScaled = oldQtyScaled - qtyScaled;
    effectiveUnitCost = params.unitCost ?? oldAvgCostNum;
    newAvgCost = oldAvgCostNum;
  }

  const signedQtyScaled = isInbound ? qtyScaled : -qtyScaled;
  const totalValue = params.quantity * effectiveUnitCost;

  await tx.inventoryBalance.upsert({
    where: {
      orgId_warehouseId_productId: {
        orgId: ctx.orgId,
        warehouseId: warehouse.id,
        productId: product.id,
      },
    },
    create: {
      orgId: ctx.orgId,
      warehouseId: warehouse.id,
      productId: product.id,
      quantityOnHand: new Prisma.Decimal(formatScaledDecimal(newQtyScaled)),
      quantityReserved: new Prisma.Decimal(0),
      averageCost: new Prisma.Decimal(newAvgCost.toFixed(4)),
    },
    update: {
      quantityOnHand: new Prisma.Decimal(formatScaledDecimal(newQtyScaled)),
      averageCost: new Prisma.Decimal(newAvgCost.toFixed(4)),
    },
  });

  const movement = await tx.stockMovement.create({
    data: {
      orgId: ctx.orgId,
      warehouseId: warehouse.id,
      productId: product.id,
      unitId,
      partyId: params.partyId ?? null,
      movementType: params.movementType,
      quantityDelta: new Prisma.Decimal(formatScaledDecimal(signedQtyScaled)),
      unitCost: new Prisma.Decimal(effectiveUnitCost.toFixed(4)),
      totalValue: new Prisma.Decimal(totalValue.toFixed(4)),
      balanceAfter: new Prisma.Decimal(formatScaledDecimal(newQtyScaled)),
      batchNumber: params.batchNumber ?? null,
      sourceType: params.sourceType,
      sourceId: params.sourceId ?? null,
      notes: params.notes ?? null,
      movementDate: params.movementDate,
      createdBy: ctx.userId,
    },
    include: {
      warehouse: { select: { id: true, name: true, code: true } },
      product: { select: { id: true, name: true, sku: true } },
      unit: { select: { id: true, name: true, abbreviation: true } },
    },
  });

  await tx.auditLog.create({
    data: {
      orgId: ctx.orgId,
      userId: ctx.userId,
      entityType: "StockMovement",
      entityId: movement.id,
      action: "CREATE",
      after: {
        warehouse: warehouse.code,
        product: product.name,
        movementType: params.movementType,
        quantityDelta: formatScaledDecimal(signedQtyScaled),
        balanceAfter: formatScaledDecimal(newQtyScaled),
      },
    },
  });

  return {
    movement,
    effectiveUnitCost,
    balanceAfter: Number(formatScaledDecimal(newQtyScaled)),
  };
}

function parseUtcDate(dateStr: string): Date {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    throw new InventoryError("Invalid movement date.", 400);
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export const inventoryService = {
  async ensureDefaultWarehouse(ctx: TenantContext) {
    assertTenantContext(ctx);
    const count = await prisma.warehouse.count({ where: { orgId: ctx.orgId } });
    if (count > 0) return;

    const defaultBranch = await prisma.branch.findFirst({
      where: { orgId: ctx.orgId, isDefault: true },
      select: { id: true, address: true },
    });

    await prisma.warehouse.create({
      data: {
        orgId: ctx.orgId,
        branchId: defaultBranch?.id ?? null,
        name: "Main Warehouse",
        code: "MAIN",
        address: defaultBranch?.address ?? null,
        isDefault: true,
      },
    });
  },

  async listWarehouses(ctx: TenantContext) {
    assertTenantContext(ctx);
    await this.ensureDefaultWarehouse(ctx);

    const warehouses = await prisma.warehouse.findMany({
      where: { orgId: ctx.orgId, status: "ACTIVE" },
      include: {
        branch: { select: { id: true, name: true } },
        _count: { select: { balances: true } },
      },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    });

    return warehouses.map((w) => ({
      id: w.id,
      name: w.name,
      code: w.code,
      address: w.address,
      isDefault: w.isDefault,
      branch: w.branch,
      trackedItemsCount: w._count.balances,
    }));
  },

  async createWarehouse(ctx: TenantContext, input: CreateWarehouseInput) {
    assertTenantContext(ctx);
    const code = input.code.trim().toUpperCase();

    const existing = await prisma.warehouse.findFirst({
      where: { orgId: ctx.orgId, code },
      select: { id: true },
    });
    if (existing) {
      throw new InventoryError(`Warehouse code "${code}" already exists.`, 409);
    }

    return prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.warehouse.updateMany({
          where: { orgId: ctx.orgId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const created = await tx.warehouse.create({
        data: {
          orgId: ctx.orgId,
          branchId: input.branchId ?? null,
          name: input.name.trim(),
          code,
          address: input.address?.trim() || null,
          isDefault: input.isDefault ?? false,
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Warehouse",
          entityId: created.id,
          action: "CREATE",
          after: { name: created.name, code: created.code },
        },
      });

      return created;
    });
  },

  async listBalances(ctx: TenantContext, filters: { warehouseId?: string; query?: string }) {
    assertTenantContext(ctx);
    await this.ensureDefaultWarehouse(ctx);

    const where: Prisma.InventoryBalanceWhereInput = {
      orgId: ctx.orgId,
      warehouse: { status: "ACTIVE" },
      product: { status: "ACTIVE" },
    };
    if (filters.warehouseId) {
      where.warehouseId = filters.warehouseId;
    }
    if (filters.query && filters.query.trim()) {
      const q = filters.query.trim();
      where.product = {
        status: "ACTIVE",
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { localName: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
        ],
      };
    }

    const rows = await prisma.inventoryBalance.findMany({
      where,
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
        product: {
          select: {
            id: true,
            name: true,
            localName: true,
            sku: true,
            defaultUnit: { select: { id: true, name: true, abbreviation: true } },
          },
        },
      },
      orderBy: [{ product: { name: "asc" } }],
    });

    return rows.map((row) => {
      const onHand = Number(row.quantityOnHand);
      const reserved = Number(row.quantityReserved);
      const available = onHand - reserved;
      const avgCost = Number(row.averageCost);
      return {
        id: row.id,
        warehouse: row.warehouse,
        product: {
          id: row.product.id,
          name: row.product.name,
          localName: row.product.localName,
          sku: row.product.sku,
          unit: row.product.defaultUnit,
        },
        quantityOnHand: onHand,
        quantityReserved: reserved,
        quantityAvailable: available,
        averageCost: avgCost,
        stockValue: onHand * avgCost,
      };
    });
  },

  async listMovements(
    ctx: TenantContext,
    filters: {
      warehouseId?: string;
      productId?: string;
      movementType?: StockMovementType;
      page: number;
      pageSize: number;
    }
  ) {
    assertTenantContext(ctx);
    const where: Prisma.StockMovementWhereInput = { orgId: ctx.orgId };
    if (filters.warehouseId) where.warehouseId = filters.warehouseId;
    if (filters.productId) where.productId = filters.productId;
    if (filters.movementType) where.movementType = filters.movementType;

    const [items, total] = await Promise.all([
      prisma.stockMovement.findMany({
        where,
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
          product: { select: { id: true, name: true, sku: true } },
          unit: { select: { id: true, name: true, abbreviation: true } },
          party: { select: { id: true, name: true } },
        },
        orderBy: [{ movementDate: "desc" }, { createdAt: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.stockMovement.count({ where }),
    ]);

    return {
      data: items.map((m) => ({
        id: m.id,
        movementDate: m.movementDate.toISOString().slice(0, 10),
        movementType: m.movementType,
        quantityDelta: Number(m.quantityDelta),
        unitCost: Number(m.unitCost),
        totalValue: Number(m.totalValue),
        balanceAfter: Number(m.balanceAfter),
        batchNumber: m.batchNumber,
        sourceType: m.sourceType,
        notes: m.notes,
        warehouse: m.warehouse,
        product: m.product,
        unit: m.unit,
        party: m.party,
      })),
      total,
      meta: {
        page: filters.page,
        pageSize: filters.pageSize,
        total,
      },
    };
  },

  async recordMovement(ctx: TenantContext, input: RecordStockMovementInput) {
    const movementDate = parseUtcDate(input.movementDate);
    return prisma.$transaction(
      async (tx) => {
        const res = await applyStockMovementInTx(tx, ctx, {
          warehouseId: input.warehouseId,
          productId: input.productId,
          movementType: input.movementType,
          quantity: input.quantity,
          unitCost: input.unitCost,
          batchNumber: input.batchNumber ?? null,
          sourceType: input.movementType === "OPENING" ? "OPENING_STOCK" : "ADJUSTMENT",
          notes: input.notes ?? null,
          movementDate,
        });
        return {
          id: res.movement.id,
          balanceAfter: res.balanceAfter,
          effectiveUnitCost: res.effectiveUnitCost,
        };
      },
      { maxWait: 10000, timeout: 15000 }
    );
  },

  async transferStock(ctx: TenantContext, input: TransferStockInput) {
    const movementDate = parseUtcDate(input.movementDate);
    const transferRef = crypto.randomUUID();

    return prisma.$transaction(
      async (tx) => {
        const outRes = await applyStockMovementInTx(tx, ctx, {
          warehouseId: input.fromWarehouseId,
          productId: input.productId,
          movementType: "TRANSFER_OUT",
          quantity: input.quantity,
          sourceType: "TRANSFER",
          sourceId: transferRef,
          notes: input.notes || "Inter-warehouse stock transfer (out)",
          movementDate,
        });

        const inRes = await applyStockMovementInTx(tx, ctx, {
          warehouseId: input.toWarehouseId,
          productId: input.productId,
          movementType: "TRANSFER_IN",
          quantity: input.quantity,
          unitCost: outRes.effectiveUnitCost,
          sourceType: "TRANSFER",
          sourceId: transferRef,
          notes: input.notes || "Inter-warehouse stock transfer (in)",
          movementDate,
        });

        return {
          transferId: transferRef,
          fromBalanceAfter: outRes.balanceAfter,
          toBalanceAfter: inRes.balanceAfter,
        };
      },
      { maxWait: 10000, timeout: 15000 }
    );
  },
};
