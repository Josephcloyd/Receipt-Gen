import { describe, expect, it } from "vitest";
import { computeTotals, type TotalsInput } from "./totals";
import { formatMinor, parseDecimal, safeDecimal } from "./decimal";

function run(overrides: Partial<TotalsInput>): Record<string, string> {
  const t = computeTotals({
    items: [{ qty: "1", unitPrice: "1000" }],
    discountType: "fixed",
    discountValue: "0",
    taxMode: "none",
    taxRate: "0",
    withholdingRate: "0",
    ...overrides,
  });
  return {
    subtotal: formatMinor(t.subtotal),
    discount: formatMinor(t.discount),
    vatable: formatMinor(t.vatable),
    vat: formatMinor(t.vat),
    withholding: formatMinor(t.withholding),
    total: formatMinor(t.total),
  };
}

describe("parseDecimal", () => {
  it.each([
    ["0", 2, 0n],
    ["1500.5", 2, 150050n],
    ["1500.50", 2, 150050n],
    ["0.333", 3, 333n],
    ["12", 3, 12000n],
  ])("parses %s at scale %i", (input, scale, expected) => {
    expect(parseDecimal(input, scale)).toBe(expected);
  });

  it.each(["", "-1", "1.234", "abc", "1e3", "1,000", " 1", "1234567890123"])("rejects %j at scale 2", (input) => {
    expect(() => parseDecimal(input, 2)).toThrow(/Invalid amount/);
  });

  it("safeDecimal returns 0 for incomplete input instead of throwing", () => {
    expect(safeDecimal("", 2)).toBe(0n);
    expect(safeDecimal("12.", 2)).toBe(0n);
    expect(safeDecimal("12.5", 2)).toBe(1250n);
  });
});

describe("formatMinor", () => {
  it.each([
    [0n, "0.00"],
    [5n, "0.05"],
    [150050n, "1500.50"],
    [-150n, "-1.50"],
  ])("formats %s as %s", (minor, expected) => {
    expect(formatMinor(minor)).toBe(expected);
  });
});

describe("computeTotals", () => {
  it("sums line amounts with no tax", () => {
    expect(run({ items: [{ qty: "2", unitPrice: "750.25" }] })).toMatchObject({
      subtotal: "1500.50",
      vat: "0.00",
      total: "1500.50",
    });
  });

  it("returns each line amount", () => {
    const t = computeTotals({
      items: [
        { qty: "2.5", unitPrice: "0.01" },
        { qty: "3", unitPrice: "33.33" },
      ],
      discountType: "fixed",
      discountValue: "0",
      taxMode: "none",
      taxRate: "0",
      withholdingRate: "0",
    });
    expect(t.lineAmounts).toEqual([3n, 9999n]);
  });

  it("extracts VAT from a VAT-inclusive amount", () => {
    expect(run({ items: [{ qty: "1", unitPrice: "1120" }], taxMode: "vat_inclusive", taxRate: "12" })).toMatchObject({
      vatable: "1000.00",
      vat: "120.00",
      total: "1120.00",
    });
  });

  it("keeps vatable + vat equal to gross when inclusive VAT rounds", () => {
    expect(run({ items: [{ qty: "1", unitPrice: "100" }], taxMode: "vat_inclusive", taxRate: "12" })).toMatchObject({
      vatable: "89.29",
      vat: "10.71",
      total: "100.00",
    });
  });

  it("adds VAT on top for VAT-exclusive", () => {
    expect(run({ taxMode: "vat_exclusive", taxRate: "12" })).toMatchObject({ vat: "120.00", total: "1120.00" });
  });

  it("applies a percent discount before VAT", () => {
    expect(
      run({ discountType: "percent", discountValue: "10", taxMode: "vat_exclusive", taxRate: "12" }),
    ).toMatchObject({ discount: "100.00", vat: "108.00", total: "1008.00" });
  });

  it("caps a percent discount at 100%", () => {
    expect(run({ discountType: "percent", discountValue: "150" })).toMatchObject({ discount: "1000.00", total: "0.00" });
  });

  it("clamps a fixed discount to the subtotal", () => {
    expect(run({ discountValue: "1500" })).toMatchObject({ discount: "1000.00", total: "0.00" });
  });

  it("computes withholding on the amount net of VAT", () => {
    expect(
      run({ items: [{ qty: "1", unitPrice: "1120" }], taxMode: "vat_inclusive", taxRate: "12", withholdingRate: "2" }),
    ).toMatchObject({ vatable: "1000.00", withholding: "20.00", total: "1100.00" });
  });

  it.each(["vat_exempt", "zero_rated"] as const)("treats %s as no VAT", (taxMode) => {
    expect(run({ taxMode, taxRate: "12" })).toMatchObject({ vat: "0.00", total: "1000.00" });
  });

  it("handles an empty item list as zero", () => {
    expect(run({ items: [] })).toMatchObject({ subtotal: "0.00", total: "0.00" });
  });

  it("does not mutate its input", () => {
    const items = Object.freeze([Object.freeze({ qty: "1", unitPrice: "5" })]);
    expect(() =>
      computeTotals({
        items,
        discountType: "fixed",
        discountValue: "0",
        taxMode: "none",
        taxRate: "0",
        withholdingRate: "0",
      }),
    ).not.toThrow();
  });
});
