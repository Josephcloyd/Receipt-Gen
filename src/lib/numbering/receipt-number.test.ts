import { describe, expect, it } from "vitest";
import { MONTH_CODES, formatReceiptNumber, isValidReceiptNumber, nextGuestNumber } from "./receipt-number";

describe("formatReceiptNumber (mirrors SQL format_receipt_number)", () => {
  it.each([
    ["", 1, 1, "JA001"],
    ["", 2, 1, "FE001"],
    ["", 6, 42, "JN042"],
    ["", 7, 5, "JL005"],
    ["", 12, 999, "DE999"],
    ["", 3, 1000, "MR1000"],
    ["OR-", 5, 7, "OR-MY007"],
  ])("prefix %j month %i seq %i -> %s", (prefix, month, seq, expected) => {
    expect(formatReceiptNumber(prefix, month, seq)).toBe(expected);
  });

  it("has 12 unique month codes", () => {
    expect(new Set(MONTH_CODES).size).toBe(12);
  });

  it.each([0, 13, 1.5])("rejects invalid month %s", (month) => {
    expect(() => formatReceiptNumber("", month, 1)).toThrow(RangeError);
  });

  it.each([0, -1, 2.5])("rejects invalid sequence %s", (seq) => {
    expect(() => formatReceiptNumber("", 1, seq)).toThrow(RangeError);
  });
});

describe("isValidReceiptNumber", () => {
  it.each(["JA001", "OR-JA001", "A/B_C-1"])("accepts %s", (n) => expect(isValidReceiptNumber(n)).toBe(true));
  it.each(["", "has space", "x".repeat(31), "JA001;drop"])("rejects %j", (n) =>
    expect(isValidReceiptNumber(n)).toBe(false),
  );
});

describe("nextGuestNumber (device-local counter for guest mode)", () => {
  it("starts at 001 for a new month", () => {
    expect(nextGuestNumber(null, "", new Date(2026, 0, 15))).toEqual({
      number: "JA001",
      counter: { year: 2026, month: 1, seq: 1 },
    });
  });

  it("increments within the same month", () => {
    const res = nextGuestNumber({ year: 2026, month: 1, seq: 4 }, "", new Date(2026, 0, 20));
    expect(res.number).toBe("JA005");
  });

  it("resets when the month changes", () => {
    const res = nextGuestNumber({ year: 2026, month: 1, seq: 4 }, "", new Date(2026, 1, 1));
    expect(res.number).toBe("FE001");
  });

  it("resets when the year changes", () => {
    const res = nextGuestNumber({ year: 2026, month: 3, seq: 9 }, "", new Date(2027, 2, 1));
    expect(res.number).toBe("MR001");
  });
});

describe("nextGuestNumber skipping numbers already used on this device", () => {
  it("moves past numbers the history already holds", () => {
    const taken = new Set(["JA005", "JA006"]);
    const res = nextGuestNumber({ year: 2026, month: 1, seq: 4 }, "", new Date(2026, 0, 20), (n) => taken.has(n));
    expect(res).toEqual({ number: "JA007", counter: { year: 2026, month: 1, seq: 7 } });
  });

  it("gives the first free number of a new month", () => {
    const res = nextGuestNumber(null, "OR-", new Date(2026, 1, 1), (n) => n === "OR-FE001");
    expect(res.number).toBe("OR-FE002");
  });
});
