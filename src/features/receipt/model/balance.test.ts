import { describe, expect, it } from "vitest";
import { balanceIssues, computeBalance, NO_PARTIAL_PAYMENT } from "./balance";
import type { PartialPayment, Watermark } from "./types";

const money = (minor: bigint): string => `₱${(Number(minor) / 100).toFixed(2)}`;

const partial = (overrides: Partial<PartialPayment> = {}): PartialPayment => ({
  ...NO_PARTIAL_PAYMENT,
  enabled: true,
  totalDue: "10000",
  previouslyPaid: "2000",
  ...overrides,
});

describe("computeBalance", () => {
  it("is null when the receipt is not part of a larger amount", () => {
    expect(computeBalance(NO_PARTIAL_PAYMENT, 300000n)).toBeNull();
  });

  it("subtracts earlier payments and this payment from the amount owed", () => {
    expect(computeBalance(partial(), 300000n)).toEqual({
      totalDue: 1000000n,
      previouslyPaid: 200000n,
      thisPayment: 300000n,
      remaining: 500000n,
    });
  });

  it("treats a blank 'paid before' as nothing paid yet", () => {
    expect(computeBalance(partial({ previouslyPaid: "" }), 100000n)?.remaining).toBe(900000n);
  });

  it("is null while the amount owed is still being typed", () => {
    expect(computeBalance(partial({ totalDue: "" }), 100000n)).toBeNull();
    expect(computeBalance(partial({ totalDue: "12." }), 100000n)).toBeNull();
  });
});

describe("balanceIssues", () => {
  const issues = (p: PartialPayment, thisPayment: bigint, watermark: Watermark = "partial") =>
    balanceIssues(p, thisPayment, watermark, money);

  it("has nothing to say when partial payment is off", () => {
    expect(issues(NO_PARTIAL_PAYMENT, 100n, "paid")).toEqual([]);
  });

  it("does not allow a PARTIAL stamp on a receipt that is not a part payment", () => {
    expect(issues(NO_PARTIAL_PAYMENT, 100n, "partial")).toEqual([
      {
        field: "watermark",
        message: "The PARTIAL stamp is on, but this receipt is not marked as a part payment. Turn on part payment, or pick another stamp.",
      },
    ]);
  });

  it("accepts a valid partial payment with the PARTIAL stamp", () => {
    expect(issues(partial(), 300000n)).toEqual([]);
  });

  it("asks for the full amount owed", () => {
    expect(issues(partial({ totalDue: "" }), 100n)).toEqual([
      { field: "partial.totalDue", message: "Partial payment: enter the full amount owed." },
    ]);
    expect(issues(partial({ totalDue: "0" }), 100n)[0]?.field).toBe("partial.totalDue");
  });

  it("rejects an unreadable 'paid before' amount", () => {
    expect(issues(partial({ previouslyPaid: "1.234" }), 100n)).toEqual([
      { field: "partial.previouslyPaid", message: "Partial payment: enter how much was paid before (0 if nothing)." },
    ]);
  });

  it("blocks payments that add up to more than is owed", () => {
    expect(issues(partial(), 900000n)).toEqual([
      {
        field: "partial.totalDue",
        message: "This payment and earlier payments add up to more than the ₱10000.00 owed. Only ₱8000.00 is left to pay.",
      },
    ]);
  });

  it("does not allow a PAID stamp while money is still owed", () => {
    expect(issues(partial(), 300000n, "paid")).toEqual([
      { field: "watermark", message: "The PAID stamp is on, but ₱5000.00 is still owed. Use the PARTIAL stamp instead." },
    ]);
  });

  it("does not allow a PARTIAL stamp on the payment that settles the balance", () => {
    expect(issues(partial(), 800000n, "partial")).toEqual([
      { field: "watermark", message: "This payment settles the balance. Use the PAID stamp instead of PARTIAL." },
    ]);
    expect(issues(partial(), 800000n, "paid")).toEqual([]);
  });
});
