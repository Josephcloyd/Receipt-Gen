import { describe, expect, it } from "vitest";
import { amountInWords, integerToWords } from "./amount-in-words";

describe("integerToWords", () => {
  it.each([
    [0n, "Zero"],
    [7n, "Seven"],
    [13n, "Thirteen"],
    [20n, "Twenty"],
    [42n, "Forty-Two"],
    [100n, "One Hundred"],
    [105n, "One Hundred Five"],
    [1500n, "One Thousand Five Hundred"],
    [1_000_001n, "One Million One"],
    [12_345_678n, "Twelve Million Three Hundred Forty-Five Thousand Six Hundred Seventy-Eight"],
    [2_000_000_000n, "Two Billion"],
    [999_999_999_999n, "Nine Hundred Ninety-Nine Billion Nine Hundred Ninety-Nine Million Nine Hundred Ninety-Nine Thousand Nine Hundred Ninety-Nine"],
  ])("%s -> %s", (n, words) => {
    expect(integerToWords(n)).toBe(words);
  });

  it("rejects negative numbers", () => {
    expect(() => integerToWords(-1n)).toThrow(RangeError);
  });
});

describe("amountInWords", () => {
  it("matches the PHP example from the spec", () => {
    expect(amountInWords(150050n, "PHP")).toBe("One Thousand Five Hundred Pesos and 50/100 Only");
  });

  it("uses the singular for exactly one unit", () => {
    expect(amountInWords(100n, "PHP")).toBe("One Peso Only");
    expect(amountInWords(105n, "USD")).toBe("One Dollar and 05/100 Only");
  });

  it("omits the fraction when there are no cents", () => {
    expect(amountInWords(250000n, "USD")).toBe("Two Thousand Five Hundred Dollars Only");
  });

  it("handles amounts below one unit", () => {
    expect(amountInWords(75n, "EUR")).toBe("Zero Euros and 75/100 Only");
  });

  it("falls back to the currency code for unknown currencies", () => {
    expect(amountInWords(1000n, "XYZ")).toBe("Ten XYZ Only");
  });

  it("rejects negative amounts", () => {
    expect(() => amountInWords(-1n, "PHP")).toThrow(RangeError);
  });
});
