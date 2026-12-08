import { getCurrency } from "@/lib/currency/currencies";

const ONES = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
] as const;

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"] as const;

const SCALES = ["", "Thousand", "Million", "Billion", "Trillion"] as const;

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
  }
  if (rest >= 20) {
    const unit = rest % 10;
    parts.push(unit === 0 ? TENS[Math.floor(rest / 10)] : `${TENS[Math.floor(rest / 10)]}-${ONES[unit]}`);
  } else if (rest > 0) {
    parts.push(ONES[rest]);
  }
  return parts.join(" ");
}

/** English words for a non-negative integer, Title Case, e.g. 1500n -> "One Thousand Five Hundred". */
export function integerToWords(n: bigint): string {
  if (n < 0n) {
    throw new RangeError("Amount must not be negative");
  }
  if (n === 0n) {
    return ONES[0];
  }

  const groups: string[] = [];
  let remaining = n;
  let scale = 0;
  while (remaining > 0n) {
    if (scale >= SCALES.length) {
      throw new RangeError("Amount too large to write in words");
    }
    const chunk = Number(remaining % 1000n);
    if (chunk > 0) {
      groups.unshift(SCALES[scale] ? `${belowThousand(chunk)} ${SCALES[scale]}` : belowThousand(chunk));
    }
    remaining /= 1000n;
    scale += 1;
  }
  return groups.join(" ");
}

/**
 * Amount in words as printed on receipts, from minor units:
 *   150050n PHP -> "One Thousand Five Hundred Pesos and 50/100 Only"
 *   100n    PHP -> "One Peso Only"
 */
export function amountInWords(minor: bigint, currencyCode: string): string {
  if (minor < 0n) {
    throw new RangeError("Amount must not be negative");
  }
  const whole = minor / 100n;
  const cents = minor % 100n;
  const currency = getCurrency(currencyCode);
  const unit = currency ? (whole === 1n ? currency.singular : currency.plural) : currencyCode;

  const fraction = cents > 0n ? ` and ${cents.toString().padStart(2, "0")}/100` : "";
  return `${integerToWords(whole)} ${unit}${fraction} Only`;
}
