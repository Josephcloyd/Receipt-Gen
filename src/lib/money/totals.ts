import { divRound, parseDecimal } from "./decimal";

/**
 * Receipt totals — TypeScript twin of SQL public.compute_receipt_totals.
 * Parity between the two is enforced by tests/db/parity.test.ts.
 *
 *   amount      = round(qty * unit_price)
 *   subtotal    = Σ amount
 *   discount    = percent: round(subtotal * min(pct,100) / 100) | fixed: min(value, subtotal)
 *   net         = subtotal - discount
 *   VAT incl.   : vatable = round(net / (1 + rate/100)); vat = net - vatable; gross = net
 *   VAT excl.   : vatable = net; vat = round(net * rate / 100); gross = net + vat
 *   other modes : vatable = net; vat = 0; gross = net
 *   withholding = round(vatable * wht / 100)
 *   total       = gross - withholding
 * All rounding is half away from zero to 2 decimals.
 */

export const TAX_MODES = ["none", "vat_inclusive", "vat_exclusive", "vat_exempt", "zero_rated"] as const;
export type TaxMode = (typeof TAX_MODES)[number];

export const DISCOUNT_TYPES = ["percent", "fixed"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

/** Quantities allow 3 decimals, prices 2, rates 2 (e.g. "12.50" %). */
export const QTY_SCALE = 3;
export const MONEY_SCALE = 2;
export const RATE_SCALE = 2;

const QTY_FACTOR = 10n ** BigInt(QTY_SCALE); // qty in thousandths
const PERCENT_FACTOR = 100n * 10n ** BigInt(RATE_SCALE); // 100% in hundredths of a percent
const MAX_PERCENT = PERCENT_FACTOR;

export interface LineItemAmounts {
  readonly qty: string;
  readonly unitPrice: string;
}

export interface TotalsInput {
  readonly items: readonly LineItemAmounts[];
  readonly discountType: DiscountType;
  readonly discountValue: string;
  readonly taxMode: TaxMode;
  readonly taxRate: string;
  readonly withholdingRate: string;
}

/** All amounts in minor units (centavos). */
export interface Totals {
  readonly lineAmounts: readonly bigint[];
  readonly subtotal: bigint;
  readonly discount: bigint;
  readonly vatable: bigint;
  readonly vat: bigint;
  readonly withholding: bigint;
  readonly total: bigint;
}

export function lineAmount(item: LineItemAmounts): bigint {
  const qtyMilli = parseDecimal(item.qty, QTY_SCALE);
  const priceMinor = parseDecimal(item.unitPrice, MONEY_SCALE);
  return divRound(qtyMilli * priceMinor, QTY_FACTOR);
}

function discountAmount(subtotal: bigint, type: DiscountType, value: string): bigint {
  if (type === "percent") {
    const pct = parseDecimal(value, RATE_SCALE);
    const capped = pct > MAX_PERCENT ? MAX_PERCENT : pct;
    return divRound(subtotal * capped, PERCENT_FACTOR);
  }
  const fixed = parseDecimal(value, MONEY_SCALE);
  return fixed > subtotal ? subtotal : fixed;
}

function taxBreakdown(net: bigint, mode: TaxMode, rate: string): { vatable: bigint; vat: bigint; gross: bigint } {
  const rateHundredths = parseDecimal(rate, RATE_SCALE);
  if (mode === "vat_inclusive") {
    const vatable = divRound(net * PERCENT_FACTOR, PERCENT_FACTOR + rateHundredths);
    return { vatable, vat: net - vatable, gross: net };
  }
  if (mode === "vat_exclusive") {
    const vat = divRound(net * rateHundredths, PERCENT_FACTOR);
    return { vatable: net, vat, gross: net + vat };
  }
  return { vatable: net, vat: 0n, gross: net };
}

/** Throws InvalidAmountError if any input is not a valid non-negative decimal. */
export function computeTotals(input: TotalsInput): Totals {
  const lineAmounts = input.items.map(lineAmount);
  const subtotal = lineAmounts.reduce((sum, amount) => sum + amount, 0n);
  const discount = discountAmount(subtotal, input.discountType, input.discountValue);
  const { vatable, vat, gross } = taxBreakdown(subtotal - discount, input.taxMode, input.taxRate);
  const withholding = divRound(vatable * parseDecimal(input.withholdingRate, RATE_SCALE), PERCENT_FACTOR);

  return { lineAmounts, subtotal, discount, vatable, vat, withholding, total: gross - withholding };
}
