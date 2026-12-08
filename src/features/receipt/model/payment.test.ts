import { describe, expect, it } from "vitest";
import { EMPTY_PAYMENT_DETAILS } from "./defaults";
import { PAYMENT_FIELDS, describePayment } from "./payment";

const details = (patch: Partial<typeof EMPTY_PAYMENT_DETAILS>) => ({ ...EMPTY_PAYMENT_DETAILS, ...patch });

describe("describePayment", () => {
  it("prints the method alone when no details", () => {
    expect(describePayment("cash", EMPTY_PAYMENT_DETAILS)).toBe("Cash");
  });

  it("describes a check with bank, number and date", () => {
    expect(describePayment("check", details({ bank: "BDO", checkNo: "000123", checkDate: "Jan 20, 2026" }))).toBe(
      "Check · BDO · No. 000123 · Dated Jan 20, 2026",
    );
  });

  it("describes e-wallets with the reference number", () => {
    expect(describePayment("gcash", details({ referenceNo: "1234 567 890" }))).toBe("GCash · Ref. 1234 567 890");
  });

  it("describes bank transfers", () => {
    expect(describePayment("bank_transfer", details({ bank: "BPI", referenceNo: "TX-9" }))).toBe(
      "Bank Transfer · BPI · Ref. TX-9",
    );
  });

  it("describes cards by last 4 digits", () => {
    expect(describePayment("card", details({ cardLast4: "4242" }))).toBe("Card · ending 4242");
  });

  it("uses the custom name for Other", () => {
    expect(describePayment("other", details({ otherMethod: "PayPal" }))).toBe("PayPal");
  });

  it("ignores fields that don't belong to the chosen method", () => {
    expect(describePayment("cash", details({ bank: "BDO", checkNo: "1" }))).toBe("Cash");
  });
});

describe("PAYMENT_FIELDS", () => {
  it("shows only the relevant inputs per method", () => {
    expect(PAYMENT_FIELDS.cash).toEqual([]);
    expect(PAYMENT_FIELDS.check).toEqual(["bank", "checkNo", "checkDate"]);
    expect(PAYMENT_FIELDS.bank_transfer).toEqual(["bank", "referenceNo"]);
  });
});
