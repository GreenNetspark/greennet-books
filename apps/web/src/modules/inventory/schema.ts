import { z } from "zod";

export const MANUAL_MOVEMENT_TYPES = [
  "OPENING",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "WASTAGE",
  "DAMAGE",
] as const;

export const ALL_MOVEMENT_TYPES = [
  "OPENING",
  "PURCHASE_IN",
  "SALE_OUT",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
  "TRANSFER_IN",
  "TRANSFER_OUT",
  "WASTAGE",
  "DAMAGE",
  "RETURN_IN",
  "RETURN_OUT",
] as const;

export const createWarehouseSchema = z.object({
  name: z.string().min(2, "Warehouse name is required").max(120).trim(),
  code: z
    .string()
    .min(2, "Warehouse code is required")
    .max(30)
    .regex(/^[A-Za-z0-9-]+$/, "Code may only contain letters, numbers, and hyphens")
    .trim(),
  address: z.string().max(500).trim().optional().nullable(),
  branchId: z.string().uuid().optional().nullable(),
  isDefault: z.boolean().optional().default(false),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export const recordStockMovementSchema = z.object({
  warehouseId: z.string().uuid("Select a warehouse"),
  productId: z.string().uuid("Select an item"),
  movementType: z.enum(MANUAL_MOVEMENT_TYPES),
  quantity: z.coerce.number().positive("Quantity must be greater than zero"),
  unitCost: z.coerce.number().min(0, "Unit cost cannot be negative").optional().default(0),
  movementDate: z.string().min(1, "Date is required"),
  batchNumber: z.string().max(60).trim().optional().nullable(),
  notes: z.string().max(500).trim().optional().nullable(),
});

export type RecordStockMovementInput = z.infer<typeof recordStockMovementSchema>;

export const transferStockSchema = z
  .object({
    fromWarehouseId: z.string().uuid("Select source warehouse"),
    toWarehouseId: z.string().uuid("Select destination warehouse"),
    productId: z.string().uuid("Select an item"),
    quantity: z.coerce.number().positive("Quantity must be greater than zero"),
    movementDate: z.string().min(1, "Date is required"),
    notes: z.string().max(500).trim().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.fromWarehouseId === data.toWarehouseId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Source and destination warehouses must be different.",
        path: ["toWarehouseId"],
      });
    }
  });

export type TransferStockInput = z.infer<typeof transferStockSchema>;

export const listBalancesQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  query: z.string().trim().optional(),
});

export const listMovementsQuerySchema = z.object({
  warehouseId: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  movementType: z.enum(ALL_MOVEMENT_TYPES).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});
