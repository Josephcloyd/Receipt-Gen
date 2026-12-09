/**
 * Receipt numbering: the owner's optional prefix + a running count, e.g. 001 or
 * OR-001. Nothing else is added, and the count never restarts, so a number is
 * never handed out twice. Guests are numbered by a counter kept only in their
 * own browser.
 */

/** Digits a count is padded to unless the owner's own numbers use more. */
export const SEQUENCE_WIDTH = 3;

const RECEIPT_NUMBER_PATTERN = /^[A-Za-z0-9/_-]{1,30}$/;
export const PREFIX_PATTERN = /^[A-Za-z0-9/_-]{0,12}$/;

export function formatReceiptNumber(prefix: string, seq: number, width: number = SEQUENCE_WIDTH): string {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new RangeError(`Invalid sequence: ${seq}`);
  }
  return `${prefix}${String(seq).padStart(width, "0")}`;
}

export function isValidReceiptNumber(value: string): boolean {
  return RECEIPT_NUMBER_PATTERN.test(value);
}

export interface GuestCounter {
  readonly seq: number;
  /** Digits to pad to, taken from the owner's own numbers (at least 3). */
  readonly width: number;
}

/** The running count in `number`, when it is exactly `prefix` + digits (prefix case ignored). */
export function sequenceOf(number: string, prefix: string): GuestCounter | null {
  if (!number.toUpperCase().startsWith(prefix.toUpperCase())) return null;
  const digits = number.slice(prefix.length);
  if (!/^\d{1,9}$/.test(digits)) return null;
  const seq = Number(digits);
  return seq >= 1 ? { seq, width: digits.length } : null;
}

interface NextNumberOptions {
  /** A number the owner just used (perhaps typed by hand): continue after it. */
  readonly after?: string;
  /** Numbers already issued on this device are skipped. */
  readonly isTaken?: (number: string) => boolean;
}

/** Next number for guest mode. Pure: returns the number and the new counter. */
export function nextGuestNumber(
  previous: GuestCounter | null,
  prefix: string,
  { after, isTaken = () => false }: NextNumberOptions = {},
): { number: string; counter: GuestCounter } {
  const typed = after === undefined ? null : sequenceOf(after, prefix);
  const last = typed && (!previous || typed.seq > previous.seq) ? typed : previous;
  const width = Math.max(SEQUENCE_WIDTH, last?.width ?? SEQUENCE_WIDTH);
  let seq = (last?.seq ?? 0) + 1;
  while (isTaken(formatReceiptNumber(prefix, seq, width))) seq += 1;
  return { number: formatReceiptNumber(prefix, seq, width), counter: { seq, width } };
}
