/**
 * Exact decimal helpers. Money is handled as bigint "minor units" (centavos,
 * cents) so arithmetic never touches floating point.
 */

export class InvalidAmountError extends Error {
  constructor(readonly input: string) {
    super(`Invalid amount: ${JSON.stringify(input)}`);
    this.name = "InvalidAmountError";
  }
}

const MAX_INTEGER_DIGITS = 12;

/** Parses a non-negative decimal string into an integer scaled by 10^scale. */
export function parseDecimal(input: string, scale: number): bigint {
  const pattern = new RegExp(`^(\\d{1,${MAX_INTEGER_DIGITS}})(?:\\.(\\d{1,${scale}}))?$`);
  const match = pattern.exec(input);
  if (!match) {
    throw new InvalidAmountError(input);
  }
  const whole = match[1];
  const fraction = (match[2] ?? "").padEnd(scale, "0");
  return BigInt(whole + fraction);
}

/** Like parseDecimal but yields 0 for empty/partial input (live preview while typing). */
export function safeDecimal(input: string, scale: number): bigint {
  try {
    return parseDecimal(input, scale);
  } catch {
    return 0n;
  }
}

/** Integer division rounding half away from zero (matches Postgres round()). */
export function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new RangeError("Denominator must be positive");
  }
  const sign = numerator < 0n ? -1n : 1n;
  const abs = numerator * sign;
  return sign * ((abs * 2n + denominator) / (denominator * 2n));
}

/** Formats minor units (2 decimals) as a plain decimal string, e.g. 150050n -> "1500.50". */
export function formatMinor(minor: bigint): string {
  const sign = minor < 0n ? "-" : "";
  const abs = minor < 0n ? -minor : minor;
  const whole = abs / 100n;
  const cents = (abs % 100n).toString().padStart(2, "0");
  return `${sign}${whole}.${cents}`;
}
