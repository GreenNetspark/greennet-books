import type { AccountType, UnitCategory } from "@prisma/client";

export interface DefaultAccountSeed {
  code: string;
  name: string;
  type: AccountType;
  subType: string;
  parentCode?: string;
  description: string;
}

/**
 * Standard GreenNet Books Chart of Accounts (Master Context Part 8.2).
 * Shared across all industries (General, FarmerOne, Textile, Manufacturing, etc.).
 */
export const DEFAULT_CHART_OF_ACCOUNTS: DefaultAccountSeed[] = [
  // 1000 - Assets
  { code: "1100", name: "Current Assets", type: "ASSET", subType: "CURRENT_ASSET", description: "Short-term business assets" },
  { code: "1110", name: "Cash and Cash Equivalents", type: "ASSET", subType: "CASH", parentCode: "1100", description: "Cash on hand and petty cash" },
  { code: "1120", name: "Bank Accounts", type: "ASSET", subType: "BANK", parentCode: "1100", description: "Operating bank balances" },
  { code: "1130", name: "Accounts Receivable", type: "ASSET", subType: "RECEIVABLE", parentCode: "1100", description: "Amounts owed by customers and buyers" },
  { code: "1140", name: "Customer Advances Paid", type: "ASSET", subType: "ADVANCE_ASSET", parentCode: "1100", description: "Advance refunds or contra customer advance asset" },
  { code: "1150", name: "Vendor Advances Paid", type: "ASSET", subType: "ADVANCE_ASSET", parentCode: "1100", description: "Advances paid to suppliers and farmers" },
  { code: "1160", name: "Inventory", type: "ASSET", subType: "INVENTORY", parentCode: "1100", description: "Goods and commodities held for sale or production" },
  { code: "1170", name: "Prepaid Expenses", type: "ASSET", subType: "PREPAID", parentCode: "1100", description: "Expenses paid in advance" },
  { code: "1180", name: "GST Input Tax Credit (ITC)", type: "ASSET", subType: "TAX_ASSET", parentCode: "1100", description: "Claimable CGST, SGST, and IGST input credits" },

  { code: "1200", name: "Non-Current Assets", type: "ASSET", subType: "NON_CURRENT_ASSET", description: "Long-term business assets" },
  { code: "1210", name: "Fixed Assets", type: "ASSET", subType: "FIXED_ASSET", parentCode: "1200", description: "Property, plant, and equipment" },
  { code: "1220", name: "Accumulated Depreciation", type: "ASSET", subType: "CONTRA_ASSET", parentCode: "1200", description: "Cumulative fixed asset depreciation" },

  // 2000 - Liabilities
  { code: "2100", name: "Current Liabilities", type: "LIABILITY", subType: "CURRENT_LIABILITY", description: "Short-term obligations" },
  { code: "2110", name: "Accounts Payable", type: "LIABILITY", subType: "PAYABLE", parentCode: "2100", description: "Amounts payable to vendors and farmers" },
  { code: "2120", name: "Customer Advances Received", type: "LIABILITY", subType: "ADVANCE_LIABILITY", parentCode: "2100", description: "Advances collected before invoicing" },
  { code: "2130", name: "Vendor Advances Received", type: "LIABILITY", subType: "ADVANCE_LIABILITY", parentCode: "2100", description: "Advance refunds or deposits from vendors" },
  { code: "2140", name: "GST Payable", type: "LIABILITY", subType: "TAX_LIABILITY", parentCode: "2100", description: "Output CGST, SGST, and IGST liabilities" },
  { code: "2150", name: "TDS Payable", type: "LIABILITY", subType: "TAX_LIABILITY", parentCode: "2100", description: "Tax deducted at source payable to government" },

  // 3000 - Equity
  { code: "3100", name: "Owner's Capital", type: "EQUITY", subType: "CAPITAL", description: "Invested owner capital and opening equity" },
  { code: "3200", name: "Retained Earnings", type: "EQUITY", subType: "RETAINED_EARNINGS", description: "Cumulative net profits retained in business" },

  // 4000 - Income
  { code: "4100", name: "Sales Revenue", type: "INCOME", subType: "OPERATING_INCOME", description: "Revenue from sale of goods and services" },
  { code: "4110", name: "Commission Income", type: "INCOME", subType: "COMMISSION_INCOME", description: "Agent and brokerage commission earned" },
  { code: "4120", name: "Service Charge Income", type: "INCOME", subType: "SERVICE_INCOME", description: "Transport, loading, labour, and handling fees recovered" },
  { code: "4130", name: "Other Income", type: "INCOME", subType: "OTHER_INCOME", description: "Miscellaneous non-operating income" },

  // 5000 - Expenses
  { code: "5100", name: "Cost of Goods Sold", type: "EXPENSE", subType: "COGS", description: "Direct cost of goods sold" },
  { code: "5110", name: "Purchase Expenses", type: "EXPENSE", subType: "DIRECT_EXPENSE", description: "Direct procurement and landed costs" },
  { code: "5120", name: "Transport Expenses", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Freight and vehicle transport expenses" },
  { code: "5130", name: "Labour Expenses", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Daily and contract labour charges" },
  { code: "5140", name: "Loading / Unloading", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Hamali, loading, and unloading charges" },
  { code: "5150", name: "Market Fees", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "APMC / mandi market fees" },
  { code: "5160", name: "Salaries", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Employee salaries and wages" },
  { code: "5170", name: "Rent", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Shop, godown, and office rent" },
  { code: "5180", name: "Utilities", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "Electricity, water, and internet" },
  { code: "5190", name: "Other Expenses", type: "EXPENSE", subType: "OPERATING_EXPENSE", description: "General administrative expenses" },
];

export interface DefaultUnitSeed {
  name: string;
  abbreviation: string;
  category: UnitCategory;
  precision: number;
}

export const DEFAULT_SYSTEM_UNITS: DefaultUnitSeed[] = [
  { name: "Kilogram", abbreviation: "kg", category: "WEIGHT", precision: 3 },
  { name: "Gram", abbreviation: "g", category: "WEIGHT", precision: 2 },
  { name: "Quintal", abbreviation: "qtl", category: "WEIGHT", precision: 3 },
  { name: "Tonne", abbreviation: "t", category: "WEIGHT", precision: 3 },
  { name: "Piece", abbreviation: "pcs", category: "QUANTITY", precision: 0 },
  { name: "Box", abbreviation: "box", category: "QUANTITY", precision: 0 },
  { name: "Crate", abbreviation: "crate", category: "QUANTITY", precision: 0 },
  { name: "Roll", abbreviation: "roll", category: "QUANTITY", precision: 0 },
  { name: "Metre", abbreviation: "m", category: "LENGTH", precision: 2 },
  { name: "Yard", abbreviation: "yd", category: "LENGTH", precision: 2 },
  { name: "Litre", abbreviation: "L", category: "VOLUME", precision: 2 },
  { name: "Hour", abbreviation: "hr", category: "TIME", precision: 2 },
];
