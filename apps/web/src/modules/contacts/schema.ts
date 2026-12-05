import { z } from "zod";
import { GSTIN_REGEX } from "@/lib/formatters";

export const PARTY_ROLE_VALUES = [
  "CUSTOMER",
  "SUPPLIER",
  "FARMER",
  "BUYER",
  "DEALER",
  "DISTRIBUTOR",
  "CONTRACTOR",
  "JOB_WORKER",
  "SERVICE_PROVIDER",
] as const;

export const GST_REG_TYPE_VALUES = [
  "REGISTERED",
  "UNREGISTERED",
  "COMPOSITION",
  "SEZ",
  "OVERSEAS",
  "CONSUMER",
] as const;

export const createContactSchema = z
  .object({
    name: z
      .string()
      .min(2, "Contact name must be at least 2 characters")
      .max(120, "Contact name cannot exceed 120 characters")
      .trim(),
    type: z.enum(["BUSINESS", "INDIVIDUAL", "business", "individual"]).default("BUSINESS"),
    roles: z.array(z.enum(PARTY_ROLE_VALUES)).min(1).default(["CUSTOMER"]),
    contactPerson: z.string().max(100).trim().optional().default(""),
    email: z
      .union([z.string().email("Please enter a valid email address").trim().toLowerCase(), z.literal("")])
      .optional(),
    mobile: z.string().max(20).trim().optional().default(""),
    gstRegistrationType: z.string().default("UNREGISTERED"),
    gstin: z.string().trim().optional().nullable(),
    placeOfSupply: z.string().max(80).trim().optional().default("Karnataka"),
    paymentTerms: z.string().max(50).trim().optional().default("Due on Receipt"),
    creditLimit: z.number().min(0).optional().nullable(),
    openingBalance: z.number().optional().default(0),
    billingAddress: z.string().max(500).trim().optional().default(""),
    shippingAddress: z.string().max(500).trim().optional().default(""),
    sameAsBilling: z.boolean().optional().default(false),
    village: z.string().max(120).trim().optional().nullable(),
    marketName: z.string().max(120).trim().optional().nullable(),
    bankAccountName: z.string().max(120).trim().optional().nullable(),
    bankAccountNumber: z.string().max(40).trim().optional().nullable(),
    bankIfsc: z.string().max(20).trim().optional().nullable(),
    notes: z.string().max(1000).trim().optional().nullable(),
    isDraft: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.isDraft) {
      return;
    }

    if (!data.contactPerson || data.contactPerson.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Contact person name is required",
        path: ["contactPerson"],
      });
    }

    if (!data.mobile || !/^[6-9]\d{9}$/.test(data.mobile.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Please enter a valid 10-digit Indian mobile number",
        path: ["mobile"],
      });
    }

    if (!data.billingAddress || data.billingAddress.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Billing address must be at least 5 characters",
        path: ["billingAddress"],
      });
    }

    const normalizedGstType = data.gstRegistrationType.trim().toUpperCase();
    const isGstRequired = ["REGISTERED", "COMPOSITION", "SEZ"].includes(normalizedGstType);
    if (isGstRequired) {
      if (!data.gstin || data.gstin.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "GSTIN is mandatory for registered businesses",
          path: ["gstin"],
        });
      } else if (!GSTIN_REGEX.test(data.gstin.trim().toUpperCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid GSTIN format (15 characters: e.g. 29ABCDE1234F1Z5)",
          path: ["gstin"],
        });
      }
    }
  });

export type CreateContactInput = z.infer<typeof createContactSchema>;

export const updateContactSchema = z.object({
  name: z.string().min(2).max(120).trim().optional(),
  type: z.enum(["BUSINESS", "INDIVIDUAL", "business", "individual"]).optional(),
  roles: z.array(z.enum(PARTY_ROLE_VALUES)).min(1).optional(),
  contactPerson: z.string().min(2).max(100).trim().optional(),
  email: z.union([z.string().email().trim().toLowerCase(), z.literal(""), z.null()]).optional(),
  mobile: z.string().max(20).trim().optional(),
  gstRegistrationType: z.string().optional(),
  gstin: z.string().trim().optional().nullable(),
  placeOfSupply: z.string().max(80).trim().optional(),
  paymentTerms: z.string().max(50).trim().optional(),
  creditLimit: z.number().min(0).optional().nullable(),
  openingBalance: z.number().optional(),
  billingAddress: z.string().max(500).trim().optional(),
  shippingAddress: z.string().max(500).trim().optional(),
  sameAsBilling: z.boolean().optional(),
  village: z.string().max(120).trim().optional().nullable(),
  marketName: z.string().max(120).trim().optional().nullable(),
  bankAccountName: z.string().max(120).trim().optional().nullable(),
  bankAccountNumber: z.string().max(40).trim().optional().nullable(),
  bankIfsc: z.string().max(20).trim().optional().nullable(),
  notes: z.string().max(1000).trim().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "active", "inactive"]).optional(),
});

export type UpdateContactInput = z.infer<typeof updateContactSchema>;

export const listContactsQuerySchema = z.object({
  role: z.enum(PARTY_ROLE_VALUES).optional(),
  query: z.string().trim().optional(),
  status: z.enum(["all", "active", "inactive", "ACTIVE", "INACTIVE"]).optional().default("all"),
  type: z.enum(["all", "business", "individual", "BUSINESS", "INDIVIDUAL"]).optional().default("all"),
  hasBalance: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export type ListContactsQuery = z.infer<typeof listContactsQuerySchema>;
