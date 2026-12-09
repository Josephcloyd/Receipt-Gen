import { describe, expect, it } from "vitest";
import { formatReceiptNumber, isValidReceiptNumber, nextGuestNumber, sequenceOf } from "./receipt-number";

describe("formatReceiptNumber", () => {
  it.each([
    ["", 1, 3, "001"],
    ["", 42, 3, "042"],
    ["", 1000, 3, "1000"],
    ["OR-", 7, 3, "OR-007"],
    ["JA", 3, 3, "JA003"],
    ["", 106, 4, "0106"],
  ])("prefix %j seq %i width %i -> %s", (prefix, seq, width, expected) => {
    expect(formatReceiptNumber(prefix, seq, width)).toBe(expected);
  });

  it("pads to three digits by default", () => {
    expect(formatReceiptNumber("", 5)).toBe("005");
  });

  it.each([0, -1, 2.5])("rejects invalid sequence %s", (seq) => {
    expect(() => formatReceiptNumber("", seq)).toThrow(RangeError);
  });
});

describe("isValidReceiptNumber", () => {
  it.each(["001", "OR-001", "A/B_C-1"])("accepts %s", (n) => expect(isValidReceiptNumber(n)).toBe(true));
  it.each(["", "has space", "x".repeat(31), "JA001;drop"])("rejects %j", (n) =>
    expect(isValidReceiptNumber(n)).toBe(false),
  );
});

describe("sequenceOf", () => {
  it.each([
    ["105", "", { seq: 105, width: 3 }],
    ["0106", "", { seq: 106, width: 4 }],
    ["OR-007", "OR-", { seq: 7, width: 3 }],
    ["or-007", "OR-", { seq: 7, width: 3 }],
    ["7", "", { seq: 7, width: 1 }],
  ])("reads %j with prefix %j", (number, prefix, expected) => {
    expect(sequenceOf(number, prefix)).toEqual(expected);
  });

  it.each([
    ["", ""],
    ["OR-", "OR-"],
    ["JADE003", ""],
    ["INV-12", "OR-"],
    ["0", ""],
  ])("finds no running count in %j with prefix %j", (number, prefix) => {
    expect(sequenceOf(number, prefix)).toBeNull();
  });
});

describe("nextGuestNumber (device-local running count)", () => {
  it("starts at 001 with no prefix: numbers only", () => {
    expect(nextGuestNumber(null, "")).toEqual({ number: "001", counter: { seq: 1, width: 3 } });
  });

  it("puts the owner's prefix in front and nothing else", () => {
    expect(nextGuestNumber({ seq: 2, width: 3 }, "JA").number).toBe("JA003");
  });

  it("keeps counting and never restarts", () => {
    expect(nextGuestNumber({ seq: 41, width: 3 }, "").number).toBe("042");
    expect(nextGuestNumber({ seq: 999, width: 3 }, "").number).toBe("1000");
  });

  it("follows on from a number the owner typed", () => {
    expect(nextGuestNumber(null, "", { after: "105" })).toEqual({ number: "106", counter: { seq: 106, width: 3 } });
    expect(nextGuestNumber({ seq: 3, width: 3 }, "OR-", { after: "OR-0050" }).number).toBe("OR-0051");
  });

  it("never goes backwards when the typed number is lower than the count", () => {
    expect(nextGuestNumber({ seq: 10, width: 3 }, "", { after: "005" }).number).toBe("011");
  });

  it("ignores a typed number that does not end in a plain count", () => {
    expect(nextGuestNumber({ seq: 2, width: 3 }, "", { after: "JADE003" }).number).toBe("003");
  });

  it("moves past numbers the history already holds", () => {
    const taken = new Set(["005", "006"]);
    expect(nextGuestNumber({ seq: 4, width: 3 }, "", { isTaken: (n) => taken.has(n) })).toEqual({
      number: "007",
      counter: { seq: 7, width: 3 },
    });
  });
});
