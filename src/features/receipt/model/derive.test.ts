import { describe, expect, it } from "vitest";
import { createDefaultDraft } from "./defaults";
import { deriveReceipt, findIssues } from "./derive";
import type { ReceiptDraft } from "./types";

let counter = 0;
const ids = (): string => `id-${(counter += 1)}`;

function draft(overrides: Partial<ReceiptDraft> = {}): ReceiptDraft {
  const base = createDefaultDraft(ids, new Date(2026, 0, 15));
  return {
    ...base,
    branding: { ...base.branding, businessName: "Cloy's Bakery" },
    details: { ...base.details, number: "JA001", payerName: "Juan Dela Cruz" },
    items: [{ id: "a", description: "Ensaymada", qty: "3", unitPrice: "500.1666" }],
    ...overrides,
  };
}

describe("deriveReceipt", () => {
  it("computes formatted totals and words from the draft", () => {
    const d = deriveReceipt(draft({ items: [{ id: "a", description: "Cake", qty: "2", unitPrice: "750.25" }] }));
    expect(d.totals.total).toBe(150050n);
    expect(d.money(d.totals.total)).toBe("₱1,500.50");
    expect(d.amountWords).toBe("One Thousand Five Hundred Pesos and 50/100 Only");
    expect(d.lines[0]).toMatchObject({ description: "Cake", qtyText: "2", unitPriceText: "₱750.25", amountText: "₱1,500.50" });
  });

  it("treats half-typed numbers as zero so the preview never crashes", () => {
    const d = deriveReceipt(draft({ items: [{ id: "a", description: "x", qty: "1.", unitPrice: "abc" }] }));
    expect(d.totals.total).toBe(0n);
  });

  it("formats dates in the receipt's locale", () => {
    const d = deriveReceipt(draft());
    expect(d.dateText).toBe("January 15, 2026");
  });
});

describe("findIssues (verification before export)", () => {
  it("passes a complete receipt", () => {
    const ok = draft({ items: [{ id: "a", description: "Cake", qty: "1", unitPrice: "100" }] });
    expect(findIssues(ok)).toEqual([]);
  });

  it("lists every missing required field", () => {
    const base = draft();
    const bad: ReceiptDraft = {
      ...base,
      branding: { ...base.branding, businessName: " " },
      details: { ...base.details, number: "", date: "", payerName: "" },
      items: [],
    };
    expect(findIssues(bad).map((i) => i.field)).toEqual(["businessName", "number", "date", "payerName", "items", "total"]);
  });

  it("flags invalid amounts and empty descriptions per row", () => {
    const issues = findIssues(
      draft({
        items: [
          { id: "a", description: "", qty: "1", unitPrice: "100" },
          { id: "b", description: "Thing", qty: "0", unitPrice: "100" },
          { id: "c", description: "Other", qty: "1", unitPrice: "1.234" },
        ],
      }),
    );
    expect(issues.map((i) => i.field)).toEqual(["items.0.description", "items.1.qty", "items.2.unitPrice"]);
  });

  it("rejects malformed receipt numbers", () => {
    const base = draft({ items: [{ id: "a", description: "x", qty: "1", unitPrice: "1" }] });
    expect(findIssues({ ...base, details: { ...base.details, number: "A 1" } }).map((i) => i.field)).toEqual(["number"]);
  });

  it("requires total > 0", () => {
    const issues = findIssues(draft({ items: [{ id: "a", description: "Free", qty: "1", unitPrice: "0" }] }));
    expect(issues.map((i) => i.field)).toEqual(["total"]);
  });

  it("rejects percent discounts over 100 and rates of 100 or more", () => {
    const base = draft({ items: [{ id: "a", description: "x", qty: "1", unitPrice: "100" }] });
    const issues = findIssues({
      ...base,
      totals: { discountType: "percent", discountValue: "120", taxMode: "vat_exclusive", taxRate: "100", withholdingRate: "abc" },
    });
    expect(issues.map((i) => i.field)).toEqual(["discountValue", "taxRate", "withholdingRate"]);
  });
});

describe("partial payments", () => {
  const partialDraft = (previouslyPaid: string): ReceiptDraft => {
    const base = draft({ items: [{ id: "a", description: "Tuition, 2nd instalment", qty: "1", unitPrice: "5000" }] });
    return {
      ...base,
      partial: { enabled: true, totalDue: "20000", previouslyPaid, firstReceiptNo: "JA001" },
      layout: { ...base.layout, watermark: "partial" },
    };
  };

  it("works out the balance from the receipt total", () => {
    expect(deriveReceipt(partialDraft("5000")).balance).toEqual({
      totalDue: 2000000n,
      previouslyPaid: 500000n,
      thisPayment: 500000n,
      remaining: 1000000n,
    });
  });

  it("has no balance on an ordinary receipt", () => {
    expect(deriveReceipt(draft()).balance).toBeNull();
  });

  it("is ready when the payments fit within the amount owed", () => {
    expect(findIssues(partialDraft("5000"))).toEqual([]);
  });

  it("flags payments that add up to more than is owed", () => {
    expect(findIssues(partialDraft("16000")).map((i) => i.field)).toEqual(["partial.totalDue"]);
  });
});
