import { describe, expect, it } from "vitest";
import { CURRENCIES, formatMoney, getCurrency, isSupportedCurrency } from "./currencies";

describe("currency registry", () => {
  it("defaults to PHP with the peso sign", () => {
    expect(getCurrency("PHP")).toMatchObject({ code: "PHP", symbol: "₱", singular: "Peso", plural: "Pesos" });
  });

  it("includes USD and EUR", () => {
    expect(isSupportedCurrency("USD")).toBe(true);
    expect(isSupportedCurrency("EUR")).toBe(true);
    expect(isSupportedCurrency("JPY")).toBe(false); // only 2-decimal currencies are supported
  });

  it("every entry has a 3-letter code and names", () => {
    for (const c of CURRENCIES) {
      expect(c.code).toMatch(/^[A-Z]{3}$/);
      expect(c.singular.length).toBeGreaterThan(0);
      expect(c.plural.length).toBeGreaterThan(0);
    }
  });
});

describe("formatMoney", () => {
  it("formats PHP for the Philippines", () => {
    expect(formatMoney(150050n, "PHP", "en-PH")).toBe("₱1,500.50");
  });

  it("formats USD in en-US", () => {
    expect(formatMoney(123456789n, "USD", "en-US")).toBe("$1,234,567.89");
  });

  it("uses locale separators for EUR in de-DE", () => {
    expect(formatMoney(150050n, "EUR", "de-DE").replace(/\s/g, " ")).toBe("1.500,50 €");
  });

  it("always shows two decimals", () => {
    expect(formatMoney(100n, "PHP", "en-PH")).toBe("₱1.00");
  });

  it("formats large amounts without precision loss", () => {
    expect(formatMoney(999999999999999n, "PHP", "en-PH")).toBe("₱9,999,999,999,999.99");
  });
});
