import { describe, expect, it } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import type { ReceiptDraft } from "../model/types";
import {
  clashIssue,
  duplicateDraft,
  nextPaymentDraft,
  periodTotals,
  recordIssued,
  searchEntries,
  summarize,
  toCsv,
  voidRecord,
  type HistoryRecord,
} from "./model";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;
const NOW = new Date("2026-12-08T10:00:00Z");

function receipt(number: string, payerName: string, price: string, date = "2026-12-08", currency = "PHP"): ReceiptDraft {
  const base = createDefaultDraft(ids, new Date(2026, 11, 8));
  return {
    ...base,
    branding: { ...base.branding, businessName: "Cloy's Bakery" },
    details: { ...base.details, number, payerName, date, currency, locale: currency === "USD" ? "en-US" : "en-PH" },
    items: [{ id: ids(), description: "Ube cake", qty: "1", unitPrice: price }],
  };
}

function issued(draft: ReceiptDraft, id = ids()): HistoryRecord {
  const record = recordIssued([], draft, null, id, NOW);
  if (!record) throw new Error("expected a record");
  return record;
}

describe("recordIssued", () => {
  it("records a new receipt as issued", () => {
    const record = issued(receipt("DE001", "Ana", "1500"), "r1");
    expect(record).toMatchObject({ id: "r1", number: "DE001", status: "issued", issuedAt: NOW.toISOString(), voidReason: "" });
  });

  it("updates the same record when the receipt it was opened from is sent again", () => {
    const first = issued(receipt("DE001", "Ana", "1500"), "r1");
    const later = new Date("2026-12-09T10:00:00Z");
    const edited = receipt("DE001", "Ana Cruz", "1500");
    const again = recordIssued([first], edited, { id: "r1", number: "DE001", isVoid: false }, "r2", later);
    expect(again).toMatchObject({ id: "r1", issuedAt: NOW.toISOString(), updatedAt: later.toISOString() });
    expect(again?.draft.details.payerName).toBe("Ana Cruz");
  });

  it("makes a new record when the opened receipt was given a different number", () => {
    const first = issued(receipt("DE001", "Ana", "1500"), "r1");
    const again = recordIssued([first], receipt("DE002", "Ana", "1500"), { id: "r1", number: "DE001", isVoid: false }, "r2", NOW);
    expect(again?.id).toBe("r2");
  });

  it("never stores a number twice: a second send before the link is set updates the first record", () => {
    const first = issued(receipt("DE001", "Ana", "1500"), "r1");
    const again = recordIssued([first], receipt("DE001", "Ana", "1500"), null, "r2", NOW);
    expect(again?.id).toBe("r1");
  });

  it("never re-records a voided receipt", () => {
    const voided = voidRecord(issued(receipt("DE001", "Ana", "1500"), "r1"), "Wrong amount", NOW);
    expect(recordIssued([voided], voided.draft, { id: "r1", number: "DE001", isVoid: true }, "r2", NOW)).toBeNull();
  });
});

describe("voidRecord", () => {
  it("keeps the number and records the reason, without changing the original", () => {
    const record = issued(receipt("DE001", "Ana", "1500"));
    const voided = voidRecord(record, "  Customer paid twice  ", NOW);
    expect(voided).toMatchObject({ number: "DE001", status: "void", voidReason: "Customer paid twice", voidedAt: NOW.toISOString() });
    expect(record.status).toBe("issued");
  });
});

describe("clashIssue (no receipt number is used twice)", () => {
  const records = [issued(receipt("DE001", "Ana", "1500"), "r1")];

  it("flags a number already issued on this device", () => {
    expect(clashIssue(records, receipt("de001", "Ben", "10"), null)).toEqual({
      field: "number",
      message: "Receipt no. DE001 was already issued to Ana on December 8, 2026. Use the next free number.",
    });
  });

  it("allows the receipt that owns the number", () => {
    expect(clashIssue(records, receipt("DE001", "Ana", "1500"), { id: "r1", number: "DE001", isVoid: false })).toBeNull();
  });

  it("keeps voided numbers out of use too", () => {
    const voided = [voidRecord(records[0], "Mistake", NOW)];
    expect(clashIssue(voided, receipt("DE001", "Ben", "10"), null)?.message).toBe(
      "Receipt no. DE001 belongs to a voided receipt (December 8, 2026). Voided numbers are never reused. Use the next free number.",
    );
  });

  it("is quiet for a new number", () => {
    expect(clashIssue(records, receipt("DE002", "Ben", "10"), null)).toBeNull();
  });
});

describe("summaries, search and totals", () => {
  const entries = [
    summarize(issued(receipt("DE003", "Carla Reyes", "1500.50"))),
    summarize(issued(receipt("DE002", "Ben Santos", "250", "2026-12-01"))),
    summarize(voidRecord(issued(receipt("DE001", "Ana", "999", "2026-12-08")), "Typo", NOW)),
    summarize(issued(receipt("NO009", "Dan", "40", "2026-11-30", "USD"))),
    summarize(issued(receipt("DE004", "Eve", "60", "2026-12-08", "USD"))),
  ];

  it("summarises a record for the list", () => {
    expect(entries[0]).toMatchObject({ payerName: "Carla Reyes", total: 150050n, amountText: "₱1,500.50", dateText: "December 8, 2026" });
  });

  it("finds receipts by number, payer, date or amount", () => {
    const numbers = (query: string): string[] => searchEntries(entries, query).map((e) => e.record.number);
    expect(numbers("de002")).toEqual(["DE002"]);
    expect(numbers("reyes")).toEqual(["DE003"]);
    expect(numbers("2026-12-01")).toEqual(["DE002"]);
    expect(numbers("november")).toEqual(["NO009"]);
    expect(numbers("1,500")).toEqual(["DE003"]);
    expect(numbers("  ")).toHaveLength(5);
  });

  it("adds up today's and this month's receipts per currency, leaving out voids", () => {
    const totals = periodTotals(entries, "2026-12-08");
    expect(totals.today).toEqual([
      { currency: "PHP", total: 150050n, count: 1, text: "₱1,500.50" },
      { currency: "USD", total: 6000n, count: 1, text: "$60.00" },
    ]);
    expect(totals.month).toEqual([
      { currency: "PHP", total: 175050n, count: 2, text: "₱1,750.50" },
      { currency: "USD", total: 6000n, count: 1, text: "$60.00" },
    ]);
  });

  it("exports a spreadsheet-safe CSV", () => {
    const tricky = summarize(issued(receipt("DE005", '=HYPERLINK("x"), "Inc"', "10")));
    const lines = toCsv([entries[2], tricky]).split("\r\n");
    expect(lines[0].startsWith("﻿Receipt no.,Date,Title,Received from")).toBe(true);
    expect(lines[1]).toContain("DE001,2026-12-08,Official Receipt,Ana,,PHP,999.00,Cash,Void,Typo");
    expect(lines[2]).toContain(`"'=HYPERLINK(""x""), ""Inc"""`);
  });
});

describe("starting new receipts from history", () => {
  it("duplicates a receipt with fresh ids, today's date and no number", () => {
    const record = issued(receipt("DE001", "Ana", "1500", "2026-11-02"));
    const copy = duplicateDraft(record, ids, "2026-12-08");
    expect(copy.details).toMatchObject({ number: "", date: "2026-12-08", payerName: "Ana" });
    expect(copy.items[0].id).not.toBe(record.draft.items[0].id);
    expect(copy.items[0].description).toBe("Ube cake");
  });

  it("sets up the next payment towards the same amount owed", () => {
    const first = receipt("DE001", "Ana", "5000");
    const record = issued({
      ...first,
      partial: { enabled: true, totalDue: "20000", previouslyPaid: "0", firstReceiptNo: "" },
      layout: { ...first.layout, watermark: "partial" },
    });
    const next = nextPaymentDraft(record, ids, "2026-12-20");
    expect(next?.partial).toEqual({ enabled: true, totalDue: "20000", previouslyPaid: "5000.00", firstReceiptNo: "DE001" });
    expect(next?.details).toMatchObject({ number: "", date: "2026-12-20", payerName: "Ana" });
    expect(next?.items).toHaveLength(1);
    expect(next?.items[0]).toMatchObject({ description: "Ube cake", qty: "1", unitPrice: "" });
    expect(next?.layout.watermark).toBe("partial");
  });

  it("has no next payment once the balance is settled", () => {
    expect(nextPaymentDraft(issued(receipt("DE001", "Ana", "10")), ids, "2026-12-20")).toBeNull();
  });
});
