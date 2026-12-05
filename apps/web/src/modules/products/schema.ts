import { z } from "zod";

export const PRODUCT_TYPE_VALUES = [
  "GOODS",
  "SERVICE",
  "RAW_MATERIAL",
  "FINISHED_GOODS",
  "SEMI_FINISHED",
  "CONSUMABLE",
  "ASSET",
] as const;

export const UNIT_CATEGORY_VALUES = [
  "WEIGHT",
  "VOLUME",
  "LENGTH",
  "QUANTITY",
  "TIME",
  "AREA",
] as const;

export const createUnitSchema = z.object({
  name: z.string().min(1, "Unit name is required").max(60).trim(),
  abbreviation: z.string().min(1, "Abbreviation is required").max(20).trim(),
  category: z.enum(UNIT_CATEGORY_VALUES),
  precision: z.coerce.number().int().min(0).max(6).default(2),
});

export type CreateUnitInput = z.infer<typeof createUnitSchema>;

export const createProductSchema = z.object({
  name: z
    .string()
    .min(2, "Item name must be at least 2 characters")
    .max(150, "Item name cannot exceed 150 characters")
    .trim(),
  localName: z.string().max(150).trim().optional().nullable(),
  sku: z.string().max(60).trim().optional().nullable(),
  type: z.enum(PRODUCT_TYPE_VALUES).default("GOODS"),
  hsnSacCode: z.string().max(16).trim().optional().nullable(),
  gstRate: z.coerce.number().min(0).max(100).default(0),
  defaultUnitId: z.string().uuid("Please select a unit of measurement"),
  purchasePrice: z.coerce.number().min(0).optional().nullable(),
  sellingPrice: z.coerce.number().min(0).optional().nullable(),
  trackInventory: z.boolean().default(true),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object({
  name: z.string().min(2).max(150).trim().optional(),
  localName: z.string().max(150).trim().optional().nullable(),
  sku: z.string().max(60).trim().optional().nullable(),
  type: z.enum(PRODUCT_TYPE_VALUES).optional(),
  hsnSacCode: z.string().max(16).trim().optional().nullable(),
  gstRate: z.coerce.number().min(0).max(100).optional(),
  defaultUnitId: z.string().uuid().optional(),
  purchasePrice: z.coerce.number().min(0).optional().nullable(),
  sellingPrice: z.coerce.number().min(0).optional().nullable(),
  trackInventory: z.boolean().optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
});

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const listProductsQuerySchema = z.object({
  type: z.enum(PRODUCT_TYPE_VALUES).optional(),
  query: z.string().trim().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "all"]).optional().default("all"),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
