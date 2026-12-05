import { z } from "zod";

export const TRANSACTION_TYPE_VALUES = [
  "SALES_INVOICE",
  "PURCHASE_BILL",
  "CREDIT_NOTE",
  "DEBIT_NOTE",
] as const;

export const TRANSACTION_STATUS_VALUES = [
  "DRAFT",
  "POSTED",
  "PARTIAL",
  "PAID",
  "VOID",
] as const;

export const transactionLineInputSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  unitId: z.string().uuid().optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
  description: z.string().min(1, "Description is required").max(300).trim(),
  hsnSacCode: z.string().max(16).trim().optional().nullable(),
  quantity: z.coerce.number().positive("Quantity must be greater than 0"),
  unitPrice: z.coerce.number().min(0, "Rate cannot be negative"),
  discountAmount: z.coerce.number().min(0).optional().default(0),
  gstRate: z.coerce.number().min(0).max(100).optional().default(0),
});

export const createTransactionSchema = z.object({
  type: z.enum(TRANSACTION_TYPE_VALUES),
  partyId: z.string().uuid("Select a customer or vendor"),
  warehouseId: z.string().uuid().optional().nullable(),
  issueDate: z.string().min(1, "Issue date is required"),
  dueDate: z.string().optional().nullable(),
  placeOfSupply: z.string().min(1, "Place of supply is required").max(80).trim(),
  notes: z.string().max(1000).trim().optional().nullable(),
  postImmediately: z.boolean().optional().default(true),
  lines: z.array(transactionLineInputSchema).min(1, "At least one line item is required"),
});

export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const listTransactionsQuerySchema = z.object({
  type: z.enum(TRANSACTION_TYPE_VALUES).optional(),
  status: z.enum(["all", ...TRANSACTION_STATUS_VALUES]).optional().default("all"),
  partyId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
