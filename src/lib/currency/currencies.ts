import { formatMinor } from "@/lib/money/decimal";

/**
 * Supported currencies. Only 2-decimal currencies are allowed because amounts
 * are stored as numeric(14,2) and rounded to 2 decimals everywhere.
 */
export interface Currency {
  readonly code: string;
  readonly symbol: string;
  /** Unit name used in "amount in words". */
  readonly singular: string;
  readonly plural: string;
  readonly defaultLocale: string;
}

export const CURRENCIES: readonly Currency[] = [
  { code: "PHP", symbol: "₱", singular: "Peso", plural: "Pesos", defaultLocale: "en-PH" },
  { code: "USD", symbol: "$", singular: "Dollar", plural: "Dollars", defaultLocale: "en-US" },
  { code: "EUR", symbol: "€", singular: "Euro", plural: "Euros", defaultLocale: "de-DE" },
  { code: "GBP", symbol: "£", singular: "Pound", plural: "Pounds", defaultLocale: "en-GB" },
  { code: "AUD", symbol: "A$", singular: "Australian Dollar", plural: "Australian Dollars", defaultLocale: "en-AU" },
  { code: "CAD", symbol: "C$", singular: "Canadian Dollar", plural: "Canadian Dollars", defaultLocale: "en-CA" },
  { code: "NZD", symbol: "NZ$", singular: "New Zealand Dollar", plural: "New Zealand Dollars", defaultLocale: "en-NZ" },
  { code: "SGD", symbol: "S$", singular: "Singapore Dollar", plural: "Singapore Dollars", defaultLocale: "en-SG" },
  { code: "HKD", symbol: "HK$", singular: "Hong Kong Dollar", plural: "Hong Kong Dollars", defaultLocale: "en-HK" },
  { code: "MYR", symbol: "RM", singular: "Ringgit", plural: "Ringgit", defaultLocale: "ms-MY" },
  { code: "THB", symbol: "฿", singular: "Baht", plural: "Baht", defaultLocale: "th-TH" },
  { code: "CNY", symbol: "¥", singular: "Yuan", plural: "Yuan", defaultLocale: "zh-CN" },
  { code: "INR", symbol: "₹", singular: "Rupee", plural: "Rupees", defaultLocale: "en-IN" },
  { code: "AED", symbol: "AED", singular: "Dirham", plural: "Dirhams", defaultLocale: "en-AE" },
  { code: "SAR", symbol: "SAR", singular: "Riyal", plural: "Riyals", defaultLocale: "en-SA" },
];

const BY_CODE: ReadonlyMap<string, Currency> = new Map(CURRENCIES.map((c) => [c.code, c]));

export const DEFAULT_CURRENCY = "PHP";

export function isSupportedCurrency(code: string): boolean {
  return BY_CODE.has(code);
}

export function getCurrency(code: string): Currency | undefined {
  return BY_CODE.get(code);
}

/**
 * Locale-aware money formatting from exact minor units. Passing a decimal
 * string to Intl keeps full precision (no float conversion).
 */
export function formatMoney(minor: bigint, currencyCode: string, locale: string): string {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return formatter.format(formatMinor(minor) as Intl.StringNumericLiteral);
}
