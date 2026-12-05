import { Prisma, type Product, type Unit } from "@prisma/client";
import type { TenantContext } from "@/shared/database";
import { productsRepository } from "./repository";
import type {
  CreateProductInput,
  CreateUnitInput,
  ListProductsQuery,
  UpdateProductInput,
} from "./schema";

export class ProductError extends Error {
  readonly status: number;

  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "ProductError";
    this.status = status;
  }
}

type ProductWithUnit = Product & {
  defaultUnit: Pick<Unit, "id" | "name" | "abbreviation" | "category">;
};

function serializeProduct(p: ProductWithUnit) {
  return {
    id: p.id,
    name: p.name,
    localName: p.localName,
    sku: p.sku,
    type: p.type,
    hsnSacCode: p.hsnSacCode,
    gstRate: Number(p.gstRate),
    defaultUnitId: p.defaultUnitId,
    unit: p.defaultUnit,
    purchasePrice: p.purchasePrice !== null ? Number(p.purchasePrice) : null,
    sellingPrice: p.sellingPrice !== null ? Number(p.sellingPrice) : null,
    trackInventory: p.trackInventory,
    status: p.status,
    createdAt: p.createdAt.toISOString(),
  };
}

export const productsService = {
  async listUnits(ctx: TenantContext) {
    return productsRepository.listUnits(ctx);
  },

  async createUnit(ctx: TenantContext, input: CreateUnitInput) {
    return productsRepository.createUnit(ctx, {
      name: input.name.trim(),
      abbreviation: input.abbreviation.trim(),
      category: input.category,
      precision: input.precision,
    });
  },

  async listProducts(ctx: TenantContext, query: ListProductsQuery) {
    const statusFilter =
      query.status === "all" ? undefined : query.status === "INACTIVE" ? "INACTIVE" : "ACTIVE";

    const result = await productsRepository.listProducts(ctx, {
      type: query.type,
      query: query.query,
      status: statusFilter,
      page: query.page,
      pageSize: query.pageSize,
    });

    return {
      data: result.items.map(serializeProduct),
      total: result.total,
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total: result.total,
      },
    };
  },

  async getById(ctx: TenantContext, id: string) {
    const item = await productsRepository.findProductById(ctx, id);
    return item ? serializeProduct(item) : null;
  },

  async createProduct(ctx: TenantContext, input: CreateProductInput) {
    const unit = await productsRepository.findAccessibleUnit(ctx, input.defaultUnitId);
    if (!unit) {
      throw new ProductError("Selected unit of measurement was not found.", 404);
    }

    const created = await productsRepository.createProduct(ctx, {
      name: input.name.trim(),
      localName: input.localName?.trim() || null,
      sku: input.sku?.trim().toUpperCase() || null,
      type: input.type,
      hsnSacCode: input.hsnSacCode?.trim() || null,
      gstRate: input.gstRate,
      defaultUnitId: unit.id,
      purchasePrice: input.purchasePrice ?? null,
      sellingPrice: input.sellingPrice ?? null,
      trackInventory: input.type === "SERVICE" ? false : input.trackInventory,
    });

    return serializeProduct(created);
  },

  async updateProduct(ctx: TenantContext, id: string, input: UpdateProductInput) {
    const patch: Prisma.ProductUpdateInput = {};

    if (input.name !== undefined) patch.name = input.name.trim();
    if (input.localName !== undefined) patch.localName = input.localName?.trim() || null;
    if (input.sku !== undefined) patch.sku = input.sku?.trim().toUpperCase() || null;
    if (input.type !== undefined) patch.type = input.type;
    if (input.hsnSacCode !== undefined) patch.hsnSacCode = input.hsnSacCode?.trim() || null;
    if (input.gstRate !== undefined) patch.gstRate = new Prisma.Decimal(input.gstRate);
    if (input.defaultUnitId !== undefined) {
      const unit = await productsRepository.findAccessibleUnit(ctx, input.defaultUnitId);
      if (!unit) {
        throw new ProductError("Selected unit of measurement was not found.", 404);
      }
      patch.defaultUnit = { connect: { id: unit.id } };
    }
    if (input.purchasePrice !== undefined) {
      patch.purchasePrice =
        input.purchasePrice !== null ? new Prisma.Decimal(input.purchasePrice) : null;
    }
    if (input.sellingPrice !== undefined) {
      patch.sellingPrice =
        input.sellingPrice !== null ? new Prisma.Decimal(input.sellingPrice) : null;
    }
    if (input.trackInventory !== undefined) patch.trackInventory = input.trackInventory;
    if (input.status !== undefined) patch.status = input.status;

    const updated = await productsRepository.updateProduct(ctx, id, patch);
    return updated ? serializeProduct(updated) : null;
  },

  async archiveProduct(ctx: TenantContext, id: string) {
    return productsRepository.archiveProduct(ctx, id);
  },
};
