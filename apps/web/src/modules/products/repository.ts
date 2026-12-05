import { Prisma, type ProductType, type RecordStatus, type UnitCategory } from "@prisma/client";
import { assertTenantContext, prisma, type TenantContext } from "@/shared/database";

export interface ProductListFilters {
  type?: ProductType;
  query?: string;
  status?: "ACTIVE" | "INACTIVE";
  page: number;
  pageSize: number;
}

export const productsRepository = {
  async listUnits(ctx: TenantContext) {
    assertTenantContext(ctx);
    return prisma.unit.findMany({
      where: {
        status: "ACTIVE",
        OR: [{ orgId: null }, { orgId: ctx.orgId }],
      },
      orderBy: [{ category: "asc" }, { name: "asc" }],
    });
  },

  async findAccessibleUnit(ctx: TenantContext, unitId: string) {
    assertTenantContext(ctx);
    return prisma.unit.findFirst({
      where: {
        id: unitId,
        status: "ACTIVE",
        OR: [{ orgId: null }, { orgId: ctx.orgId }],
      },
    });
  },

  async createUnit(
    ctx: TenantContext,
    input: { name: string; abbreviation: string; category: UnitCategory; precision: number }
  ) {
    assertTenantContext(ctx);
    return prisma.$transaction(async (tx) => {
      const unit = await tx.unit.create({
        data: {
          orgId: ctx.orgId,
          name: input.name,
          abbreviation: input.abbreviation,
          category: input.category,
          precision: input.precision,
          isSystem: false,
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Unit",
          entityId: unit.id,
          action: "CREATE",
          after: { name: unit.name, abbreviation: unit.abbreviation, category: unit.category },
        },
      });

      return unit;
    });
  },

  async listProducts(ctx: TenantContext, filters: ProductListFilters) {
    assertTenantContext(ctx);

    const where: Prisma.ProductWhereInput = {
      orgId: ctx.orgId,
      status: filters.status ?? { in: ["ACTIVE", "INACTIVE"] },
    };

    if (filters.type) {
      where.type = filters.type;
    }

    if (filters.query && filters.query.trim().length > 0) {
      const q = filters.query.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { localName: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
        { hsnSacCode: { contains: q, mode: "insensitive" } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        where,
        include: {
          defaultUnit: { select: { id: true, name: true, abbreviation: true, category: true } },
        },
        orderBy: [{ createdAt: "desc" }],
        skip: (filters.page - 1) * filters.pageSize,
        take: filters.pageSize,
      }),
      prisma.product.count({ where }),
    ]);

    return { items, total };
  },

  async findProductById(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.product.findFirst({
      where: { id, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      include: {
        defaultUnit: { select: { id: true, name: true, abbreviation: true, category: true } },
      },
    });
  },

  async createProduct(
    ctx: TenantContext,
    data: {
      name: string;
      localName: string | null;
      sku: string | null;
      type: ProductType;
      hsnSacCode: string | null;
      gstRate: number;
      defaultUnitId: string;
      purchasePrice: number | null;
      sellingPrice: number | null;
      trackInventory: boolean;
    }
  ) {
    assertTenantContext(ctx);
    return prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          orgId: ctx.orgId,
          name: data.name,
          localName: data.localName,
          sku: data.sku,
          type: data.type,
          hsnSacCode: data.hsnSacCode,
          gstRate: new Prisma.Decimal(data.gstRate),
          defaultUnitId: data.defaultUnitId,
          purchasePrice:
            data.purchasePrice !== null ? new Prisma.Decimal(data.purchasePrice) : null,
          sellingPrice:
            data.sellingPrice !== null ? new Prisma.Decimal(data.sellingPrice) : null,
          trackInventory: data.trackInventory,
        },
        include: {
          defaultUnit: { select: { id: true, name: true, abbreviation: true, category: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Product",
          entityId: product.id,
          action: "CREATE",
          after: { name: product.name, type: product.type, hsnSacCode: product.hsnSacCode },
        },
      });

      return product;
    });
  },

  async updateProduct(
    ctx: TenantContext,
    id: string,
    patch: Prisma.ProductUpdateInput
  ) {
    assertTenantContext(ctx);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.product.findFirst({
        where: { id, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      });
      if (!existing) return null;

      const updated = await tx.product.update({
        where: { id },
        data: patch,
        include: {
          defaultUnit: { select: { id: true, name: true, abbreviation: true, category: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Product",
          entityId: id,
          action: "UPDATE",
          before: { name: existing.name, status: existing.status },
          after: { name: updated.name, status: updated.status },
        },
      });

      return updated;
    });
  },

  async archiveProduct(ctx: TenantContext, id: string) {
    assertTenantContext(ctx);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.product.findFirst({
        where: { id, orgId: ctx.orgId, status: { not: "ARCHIVED" } },
      });
      if (!existing) return null;

      await tx.product.update({
        where: { id },
        data: { status: "ARCHIVED" as RecordStatus },
      });

      await tx.auditLog.create({
        data: {
          orgId: ctx.orgId,
          userId: ctx.userId,
          entityType: "Product",
          entityId: id,
          action: "DELETE",
          before: { name: existing.name, status: existing.status },
        },
      });

      return true;
    });
  },
};
