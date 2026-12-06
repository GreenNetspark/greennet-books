import { z } from "zod";

export const paymentDirectionEnum = z.enum(["INCOMING", "OUTGOING"]);

export const paymentKindEnum = z.enum([
  "INVOICE_PAYMENT",
  "CUSTOMER_ADVANCE",
  "BILL_PAYMENT",
  "VENDOR_ADVANCE",
]);

export const paymentMethodEnum = z.enum([
  "CASH",
  "BANK_TRANSFER",
  "UPI",
  "CHEQUE",
  "DEMAND_DRAFT",
  "PAYMENT_LINK",
]);

export const paymentStatusEnum = z.enum(["POSTED", "VOID"]);

export const paymentAllocationLineSchema = z.object({
  transactionId: z.string().uuid("Invalid invoice or bill ID."),
  amount: z.coerce
    .number()
    .finite()
    .positive("Allocation amount must be greater than zero.")
    .max(9999999999, "Amount exceeds allowed limit."),
});

export const createPaymentSchema = z
  .object({
    kind: paymentKindEnum,
    partyId: z.string().uuid("Select a valid contact."),
    method: paymentMethodEnum.default("BANK_TRANSFER"),
    settlementAccountId: z.string().uuid("Invalid cash or bank account.").optional(),
    paymentDate: z.string().min(4, "Payment date is required."),
    amount: z.coerce
      .number()
      .finite()
      .positive("Payment amount must be greater than zero.")
      .max(9999999999, "Amount exceeds allowed limit."),
    referenceNumber: z.string().trim().max(80).optional(),
    chequeDate: z.string().trim().optional(),
    bankName: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
    allocations: z.array(paymentAllocationLineSchema).default([]),
  })
  .superRefine((data, ctx) => {
    const isAdvance =
      data.kind === "CUSTOMER_ADVANCE" || data.kind === "VENDOR_ADVANCE";

    if (isAdvance && data.allocations.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Advance receipts/payments cannot include initial invoice or bill allocations. Record the advance first, then apply it.",
        path: ["allocations"],
      });
    }

    const seen = new Set<string>();
    let totalAlloc = 0;
    for (const alloc of data.allocations) {
      if (seen.has(alloc.transactionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Duplicate invoice/bill in allocations.",
          path: ["allocations"],
        });
        break;
      }
      seen.add(alloc.transactionId);
      totalAlloc += alloc.amount;
    }

    if (totalAlloc - data.amount > 0.0001) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Total allocated amount cannot exceed the payment amount.",
        path: ["allocations"],
      });
    }
  });

export const applyAdvanceSchema = z
  .object({
    allocationDate: z.string().min(4).optional(),
    notes: z.string().trim().max(500).optional(),
    allocations: z
      .array(paymentAllocationLineSchema)
      .min(1, "Select at least one invoice or bill to apply."),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const alloc of data.allocations) {
      if (seen.has(alloc.transactionId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Duplicate invoice/bill in allocations.",
          path: ["allocations"],
        });
        break;
      }
      seen.add(alloc.transactionId);
    }
  });

export const listPaymentsQuerySchema = z.object({
  direction: paymentDirectionEnum.optional(),
  kind: paymentKindEnum.optional(),
  partyId: z.string().uuid().optional(),
  status: z.enum(["POSTED", "VOID", "all"]).default("all"),
  hasUnallocated: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;
export type ApplyAdvanceInput = z.infer<typeof applyAdvanceSchema>;
export type ListPaymentsQuery = z.infer<typeof listPaymentsQuerySchema>;
