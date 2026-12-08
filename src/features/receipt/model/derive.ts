import { formatMoney } from "@/lib/currency/currencies";
import { parseDecimal } from "@/lib/money/decimal";
import { computeTotals, MONEY_SCALE, QTY_SCALE, RATE_SCALE, type Totals } from "@/lib/money/totals";
import { isValidReceiptNumber } from "@/lib/numbering/receipt-number";
import { amountInWords } from "@/lib/words/amount-in-words";
import { balanceIssues, computeBalance, type Balance } from "./balance";
import type { LineItem, ReceiptDraft } from "./types";

const MAX_QTY = 1_000_000n * 1000n; // qty is parsed in thousandths
const MAX_AMOUNT_MINOR = 100_000_000_000_000n; // < 1e12 major units
const MAX_RATE = 100n * 100n; // 100.00 %

export interface DerivedLine {
  readonly id: string;
  readonly description: string;
  readonly qtyText: string;
  readonly unitPriceText: string;
  readonly amountText: string;
}

export interface DerivedReceipt {
  readonly totals: Totals;
  readonly lines: readonly DerivedLine[];
  readonly amountWords: string;
  readonly dateText: string;
  readonly timeText: string;
  readonly money: (minor: bigint) => string;
  /** Present when this receipt is one payment towards a larger amount. */
  readonly balance: Balance | null;
}

export interface Issue {
  readonly field: string;
  readonly message: string;
}

function tryParse(value: string, scale: number, maxDigits = 12): bigint | null {
  try {
    const parsed = parseDecimal(value.trim(), scale);
    return value.trim().split(".")[0].length <= maxDigits ? parsed : null;
  } catch {
    return null;
  }
}

/** Valid decimal text or "0" — keeps the live preview stable while the user types. */
const orZero = (value: string, scale: number): string => (tryParse(value, scale) === null ? "0" : value.trim());

function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return valid && year >= 2000 && year <= 2999 ? date : null;
}

function safeTotals(draft: ReceiptDraft): Totals {
  return computeTotals({
    items: draft.items.map((item) => ({ qty: orZero(item.qty, QTY_SCALE), unitPrice: orZero(item.unitPrice, MONEY_SCALE) })),
    discountType: draft.totals.discountType,
    discountValue: orZero(draft.totals.discountValue, RATE_SCALE),
    taxMode: draft.totals.taxMode,
    taxRate: orZero(draft.totals.taxRate, RATE_SCALE),
    withholdingRate: orZero(draft.totals.withholdingRate, RATE_SCALE),
  });
}

export function deriveReceipt(draft: ReceiptDraft): DerivedReceipt {
  const { currency, locale } = draft.details;
  const money = (minor: bigint): string => formatMoney(minor, currency, locale);
  const totals = safeTotals(draft);
  const qtyFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const date = parseIsoDate(draft.details.date);

  return {
    totals,
    lines: draft.items.map((item, i) => ({
      id: item.id,
      description: item.description,
      qtyText: qtyFormat.format(Number(orZero(item.qty, QTY_SCALE))),
      unitPriceText: money(tryParse(item.unitPrice, MONEY_SCALE) ?? 0n),
      amountText: money(totals.lineAmounts[i]),
    })),
    amountWords: amountInWords(totals.total, currency),
    dateText: date ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(date) : "",
    timeText: /^\d{2}:\d{2}$/.test(draft.details.time)
      ? new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(new Date(`2000-01-01T${draft.details.time}`))
      : "",
    money,
    balance: computeBalance(draft.partial, totals.total),
  };
}

function itemIssues(item: LineItem, index: number): Issue[] {
  const issues: Issue[] = [];
  const row = `Item ${index + 1}`;
  const description = item.description.trim();
  if (description === "" || description.length > 1000) {
    issues.push({ field: `items.${index}.description`, message: `${row}: enter a description (up to 1,000 characters).` });
  }
  const qty = tryParse(item.qty, QTY_SCALE, 7);
  if (qty === null || qty <= 0n || qty > MAX_QTY) {
    issues.push({ field: `items.${index}.qty`, message: `${row}: quantity must be more than 0 (up to 3 decimals).` });
  }
  const price = tryParse(item.unitPrice, MONEY_SCALE);
  if (price === null) {
    issues.push({ field: `items.${index}.unitPrice`, message: `${row}: enter a price with up to 2 decimals.` });
  } else if (qty !== null && (qty * price) / 1000n >= MAX_AMOUNT_MINOR) {
    issues.push({ field: `items.${index}.unitPrice`, message: `${row}: amount is too large.` });
  }
  return issues;
}

function rateIssues(draft: ReceiptDraft): Issue[] {
  const { discountType, discountValue, taxMode, taxRate, withholdingRate } = draft.totals;
  const issues: Issue[] = [];
  const discount = tryParse(discountValue, discountType === "percent" ? RATE_SCALE : MONEY_SCALE);
  if (discount === null || (discountType === "percent" && discount > MAX_RATE)) {
    issues.push({ field: "discountValue", message: "Discount must be a valid amount (percent up to 100)." });
  }
  const needsRate = taxMode === "vat_inclusive" || taxMode === "vat_exclusive";
  const rate = tryParse(taxRate, RATE_SCALE, 2);
  if (needsRate && rate === null) {
    issues.push({ field: "taxRate", message: "Tax rate must be between 0 and 99.99%." });
  }
  if (tryParse(withholdingRate, RATE_SCALE, 2) === null) {
    issues.push({ field: "withholdingRate", message: "Withholding rate must be between 0 and 99.99%." });
  }
  return issues;
}

/** Everything that must be fixed before a receipt can be exported without a DRAFT mark. */
export function findIssues(draft: ReceiptDraft): readonly Issue[] {
  const { branding, details, items } = draft;
  const issues: Issue[] = [];

  if (branding.businessName.trim() === "") {
    issues.push({ field: "businessName", message: "Enter your business name." });
  }
  if (!isValidReceiptNumber(details.number.trim())) {
    issues.push({ field: "number", message: "Enter a receipt number (letters, numbers, - / _ only)." });
  }
  if (parseIsoDate(details.date) === null) {
    issues.push({ field: "date", message: "Enter a valid date." });
  }
  if (details.payerName.trim() === "") {
    issues.push({ field: "payerName", message: "Enter who the payment was received from." });
  }
  if (items.length === 0) {
    issues.push({ field: "items", message: "Add at least one item." });
  }

  const amountIssues = [...items.flatMap(itemIssues), ...rateIssues(draft)];
  issues.push(...amountIssues);

  if (amountIssues.length > 0) return issues;
  const { total } = safeTotals(draft);
  if (total <= 0n) {
    issues.push({ field: "total", message: "The total must be more than zero." });
    return issues;
  }
  const money = (minor: bigint): string => formatMoney(minor, details.currency, details.locale);
  issues.push(...balanceIssues(draft.partial, total, draft.layout.watermark, money));
  return issues;
}
