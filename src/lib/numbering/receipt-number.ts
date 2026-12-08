/**
 * Receipt numbering: prefix + 2-letter month code + 3-digit sequence (grows past
 * 999). Mirrors SQL public.format_receipt_number; accounts are numbered by the
 * database, guests by a counter kept only in their own browser.
 */

export const MONTH_CODES = ["JA", "FE", "MR", "AP", "MY", "JN", "JL", "AU", "SE", "OC", "NO", "DE"] as const;

const RECEIPT_NUMBER_PATTERN = /^[A-Za-z0-9/_-]{1,30}$/;
export const PREFIX_PATTERN = /^[A-Za-z0-9/_-]{0,12}$/;

export function formatReceiptNumber(prefix: string, month: number, seq: number): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Invalid month: ${month}`);
  }
  if (!Number.isInteger(seq) || seq < 1) {
    throw new RangeError(`Invalid sequence: ${seq}`);
  }
  const sequence = seq < 1000 ? String(seq).padStart(3, "0") : String(seq);
  return `${prefix}${MONTH_CODES[month - 1]}${sequence}`;
}

export function isValidReceiptNumber(value: string): boolean {
  return RECEIPT_NUMBER_PATTERN.test(value);
}

export interface GuestCounter {
  readonly year: number;
  readonly month: number;
  readonly seq: number;
}

/**
 * Next number for guest mode; resets per month and per year, and skips any
 * number `isTaken` reports as already issued. Pure: returns the new counter.
 */
export function nextGuestNumber(
  previous: GuestCounter | null,
  prefix: string,
  date: Date,
  isTaken: (number: string) => boolean = () => false,
): { number: string; counter: GuestCounter } {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const samePeriod = previous !== null && previous.year === year && previous.month === month;
  let seq = samePeriod ? previous.seq + 1 : 1;
  while (isTaken(formatReceiptNumber(prefix, month, seq))) seq += 1;
  return { number: formatReceiptNumber(prefix, month, seq), counter: { year, month, seq } };
}
