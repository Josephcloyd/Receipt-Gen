import { describe, expect, it } from "vitest";
import { STEPS, stepForIssue } from "./steps";

describe("stepForIssue", () => {
  it("sends business issues to Branding", () => {
    expect(STEPS[stepForIssue("businessName")].id).toBe("branding");
  });

  it.each(["number", "date", "payerName"])("sends %s to Details", (field) => {
    expect(STEPS[stepForIssue(field)].id).toBe("details");
  });

  it.each([
    "items",
    "items.0.qty",
    "items.12.description",
    "discountValue",
    "taxRate",
    "withholdingRate",
    "total",
    "partial.totalDue",
    "partial.previouslyPaid",
    "watermark",
  ])(
    "sends %s to Items & Totals",
    (field) => {
      expect(STEPS[stepForIssue(field)].id).toBe("items");
    },
  );

  it("falls back to Review for unknown fields", () => {
    expect(STEPS[stepForIssue("something-else")].id).toBe("review");
  });
});
