import { z } from "zod";
import { GSTIN_REGEX } from "@/lib/formatters";

export const INDUSTRY_OPTIONS = [
  { value: "GENERAL", label: "General Accounting & Trading" },
  { value: "VEGETABLE_TRADING", label: "Vegetable Trading / Commission Agent (FarmerOne)" },
  { value: "TEXTILE", label: "Textile & Garments" },
  { value: "WHOLESALE", label: "Wholesale & Distribution" },
  { value: "MANUFACTURING", label: "Manufacturing" },
  { value: "RETAIL", label: "Retail & Point of Sale" },
  { value: "CONSTRUCTION", label: "Construction & Contracting" },
  { value: "SERVICES", label: "Service Business" },
] as const;

export const ORG_GST_TYPES = [
  { value: "UNREGISTERED", label: "Unregistered Business" },
  { value: "REGISTERED", label: "Registered Business (Regular)" },
  { value: "COMPOSITION", label: "Composition Scheme" },
  { value: "SEZ", label: "Special Economic Zone (SEZ)" },
  { value: "OVERSEAS", label: "Overseas / Export" },
] as const;

export const createOrganizationSchema = z
  .object({
    name: z
      .string()
      .min(2, "Business name must be at least 2 characters")
      .max(150, "Business name cannot exceed 150 characters")
      .trim(),
    legalName: z.string().max(200).trim().optional(),
    primaryIndustry: z.enum([
      "GENERAL",
      "VEGETABLE_TRADING",
      "TEXTILE",
      "WHOLESALE",
      "MANUFACTURING",
      "RETAIL",
      "CONSTRUCTION",
      "SERVICES",
    ]),
    stateName: z.string().min(1, "Please select your state"),
    stateCode: z.string().min(1).max(4),
    gstRegistrationType: z.enum([
      "REGISTERED",
      "UNREGISTERED",
      "COMPOSITION",
      "SEZ",
      "OVERSEAS",
      "CONSUMER",
    ]),
    gstin: z.string().trim().optional(),
    pan: z.string().trim().max(10).optional(),
    fiscalYearStartMonth: z.number().int().min(1).max(12).default(4),
    branchName: z
      .string()
      .min(2, "Branch name must be at least 2 characters")
      .max(120)
      .trim()
      .default("Main Branch"),
    branchAddress: z.string().max(500).trim().optional(),
  })
  .superRefine((data, ctx) => {
    const requiresGstin = ["REGISTERED", "COMPOSITION", "SEZ"].includes(
      data.gstRegistrationType
    );

    if (requiresGstin) {
      if (!data.gstin || data.gstin.trim() === "") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "GSTIN is mandatory for GST-registered businesses",
          path: ["gstin"],
        });
      } else if (!GSTIN_REGEX.test(data.gstin.trim().toUpperCase())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid 15-character GSTIN format (e.g. 29ABCDE1234F1Z5)",
          path: ["gstin"],
        });
      }
    }
  });

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const switchOrganizationSchema = z.object({
  orgId: z.string().uuid("Invalid organization ID"),
});
