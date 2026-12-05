import { z } from "zod";
import { toScaledBigInt, ZERO_MONEY } from "./money";

export const ACCOUNT_TYPE_VALUES = [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "INCOME",
  "EXPENSE",
] as const;

export const JOURNAL_STATUS_VALUES = ["DRAFT", "POSTED", "REVERSED"] as const;

export const createAccountSchema = z.object({
  code: z
    .string()
    .min(2, "Account code must be at least 2 characters")
    .max(20, "Account code cannot exceed 20 characters")
    .regex(/^[A-Za-z0-9-]+$/, "Account code may only contain letters, numbers, and hyphens")
    .trim(),
  name: z
    .string()
    .min(2, "Account name must be at least 2 characters")
    .max(120, "Account name cannot exceed 120 characters")
    .trim(),
  type: z.enum(ACCOUNT_TYPE_VALUES),
  subType: z.string().max(60).trim().optional(),
  parentAccountId: z.string().uuid().optional().nullable(),
  description: z.string().max(300).trim().optional().nullable(),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const listAccountsQuerySchema = z.object({
  type: z.enum(ACCOUNT_TYPE_VALUES).optional(),
  query: z.string().trim().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "all"]).optional().default("ACTIVE"),
});

export type ListAccountsQuery = z.infer<typeof listAccountsQuerySchema>;

export const journalLineInputSchema = z
  .object({
    accountId: z.string().uuid("Valid account is required"),
    partyId: z.string().uuid().optional().nullable(),
    description: z.string().max(300).trim().optional().nullable(),
    debit: z.coerce.number().min(0, "Debit cannot be negative").default(0),
    credit: z.coerce.number().min(0, "Credit cannot be negative").default(0),
  })
  .superRefine((line, ctx) => {
    const debitScaled = toScaledBigInt(line.debit);
    const creditScaled = toScaledBigInt(line.credit);

    if (debitScaled === ZERO_MONEY && creditScaled === ZERO_MONEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Each journal line must have a positive debit or credit amount.",
        path: ["debit"],
      });
    }
    if (debitScaled > ZERO_MONEY && creditScaled > ZERO_MONEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A single journal line cannot have both debit and credit.",
        path: ["credit"],
      });
    }
  });

export const createJournalSchema = z
  .object({
    entryDate: z.string().min(1, "Entry date is required"),
    memo: z.string().max(500).trim().optional().nullable(),
    sourceType: z.string().min(1).max(60).trim().default("MANUAL"),
    sourceId: z.string().uuid().optional().nullable(),
    idempotencyKey: z.string().max(120).trim().optional().nullable(),
    postImmediately: z.boolean().optional().default(true),
    lines: z
      .array(journalLineInputSchema)
      .min(2, "A journal entry requires at least two lines (debit and credit)."),
  })
  .superRefine((data, ctx) => {
    let totalDebit = ZERO_MONEY;
    let totalCredit = ZERO_MONEY;
    for (const line of data.lines) {
      totalDebit += toScaledBigInt(line.debit);
      totalCredit += toScaledBigInt(line.credit);
    }

    if (totalDebit <= ZERO_MONEY || totalDebit !== totalCredit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Journal entry does not balance: total debits must equal total credits.",
        path: ["lines"],
      });
    }
  });

export type CreateJournalInput = z.infer<typeof createJournalSchema>;

export const listJournalsQuerySchema = z.object({
  status: z.enum(["DRAFT", "POSTED", "REVERSED", "all"]).optional().default("all"),
  sourceType: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(30),
});

export type ListJournalsQuery = z.infer<typeof listJournalsQuerySchema>;
