import { formatScaledDecimal, toScaledBigInt, ZERO_MONEY } from "@/modules/accounting/money";

const SCALE = BigInt(10000);

export interface GstLineInput {
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  gstRate: number;
}

export interface CalculatedGstLine {
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  lineTotal: number;
}

export function isInterStateSupply(
  orgStateName: string | null | undefined,
  placeOfSupply: string
): boolean {
  if (!orgStateName || !orgStateName.trim()) return false;
  return orgStateName.trim().toLowerCase() !== placeOfSupply.trim().toLowerCase();
}

/**
 * Computes line-level taxable amount and Indian GST split (CGST+SGST for intra-state,
 * IGST for inter-state) using exact 4-decimal BigInt arithmetic.
 */
export function calculateGstLine(
  input: GstLineInput,
  interState: boolean
): CalculatedGstLine {
  const qtyScaled = toScaledBigInt(input.quantity);
  const priceScaled = toScaledBigInt(input.unitPrice);
  const discountScaled = toScaledBigInt(input.discountAmount ?? 0);
  const rateScaled = toScaledBigInt(input.gstRate);

  const grossScaled = (qtyScaled * priceScaled) / SCALE;
  const taxableScaled = grossScaled - discountScaled;

  if (taxableScaled < ZERO_MONEY) {
    throw new Error("Line discount cannot exceed gross line amount.");
  }

  // Round tax to 2 decimal places (paise = 100 scaled units) for clean INR totals
  const rawTaxScaled = (taxableScaled * rateScaled) / (BigInt(100) * SCALE);
  const paiseUnit = BigInt(100);
  const taxScaled = ((rawTaxScaled + BigInt(50)) / paiseUnit) * paiseUnit;

  let cgstScaled = ZERO_MONEY;
  let sgstScaled = ZERO_MONEY;
  let igstScaled = ZERO_MONEY;

  if (interState) {
    igstScaled = taxScaled;
  } else {
    // Split at paise granularity so cgst + sgst === taxScaled exactly
    const totalPaise = taxScaled / paiseUnit;
    const halfPaise = totalPaise / BigInt(2);
    cgstScaled = halfPaise * paiseUnit;
    sgstScaled = taxScaled - cgstScaled;
  }

  const lineTotalScaled = taxableScaled + taxScaled;

  return {
    taxableAmount: Number(formatScaledDecimal(taxableScaled)),
    cgstAmount: Number(formatScaledDecimal(cgstScaled)),
    sgstAmount: Number(formatScaledDecimal(sgstScaled)),
    igstAmount: Number(formatScaledDecimal(igstScaled)),
    taxAmount: Number(formatScaledDecimal(taxScaled)),
    lineTotal: Number(formatScaledDecimal(lineTotalScaled)),
  };
}
