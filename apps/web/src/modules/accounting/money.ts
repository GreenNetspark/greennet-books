/**
 * Exact fixed-point arithmetic for monetary values stored as NUMERIC(20, 4).
 * Converts amounts into integer units of 1/10,000th (4 decimal places) using BigInt
 * to avoid IEEE-754 floating-point drift in double-entry balance checks.
 */

const SCALE = BigInt(10000);
export const ZERO_MONEY = BigInt(0);

export function toScaledBigInt(value: number | string): bigint {
  const str = typeof value === "number" ? value.toFixed(4) : value.trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error(`Invalid monetary value: "${value}"`);
  }

  const negative = str.startsWith("-");
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const paddedFrac = (fracPart + "0000").slice(0, 4);

  const scaled = BigInt(wholePart) * SCALE + BigInt(paddedFrac);
  return negative ? -scaled : scaled;
}

export function sumScaled(values: Array<number | string>): bigint {
  return values.reduce<bigint>((acc, val) => acc + toScaledBigInt(val), ZERO_MONEY);
}

export function formatScaledDecimal(scaled: bigint): string {
  const negative = scaled < ZERO_MONEY;
  const abs = negative ? -scaled : scaled;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(4, "0");
  return `${negative ? "-" : ""}${whole.toString()}.${frac}`;
}
