import { PAYMENT_METHOD_LABELS } from "./defaults";
import type { PaymentDetails, PaymentMethod } from "./types";

type DetailKey = keyof PaymentDetails;

/** Which detail inputs apply to each payment method (in display order). */
export const PAYMENT_FIELDS: Readonly<Record<PaymentMethod, readonly DetailKey[]>> = {
  cash: [],
  check: ["bank", "checkNo", "checkDate"],
  gcash: ["walletAccount", "referenceNo"],
  maya: ["walletAccount", "referenceNo"],
  bank_transfer: ["bank", "referenceNo"],
  card: ["cardLast4"],
  other: ["otherMethod", "referenceNo"],
};

export const PAYMENT_FIELD_LABELS: Readonly<Record<DetailKey, string>> = {
  bank: "Bank",
  checkNo: "Check no.",
  checkDate: "Check date",
  referenceNo: "Reference no.",
  walletAccount: "Account name / number",
  cardLast4: "Card last 4 digits",
  otherMethod: "Payment method name",
};

const PRINT_FORMAT: Readonly<Record<DetailKey, (value: string) => string>> = {
  bank: (v) => v,
  checkNo: (v) => `No. ${v}`,
  checkDate: (v) => `Dated ${v}`,
  referenceNo: (v) => `Ref. ${v}`,
  walletAccount: (v) => v,
  cardLast4: (v) => `ending ${v}`,
  otherMethod: (v) => v,
};

/** One printable line, e.g. "Check · BDO · No. 000123 · Dated Jan 20, 2026". */
export function describePayment(method: PaymentMethod, details: PaymentDetails): string {
  const custom = method === "other" ? details.otherMethod.trim() : "";
  const head = custom !== "" ? custom : PAYMENT_METHOD_LABELS[method];
  const parts = PAYMENT_FIELDS[method]
    .filter((key) => key !== "otherMethod")
    .flatMap((key) => {
      const value = details[key].trim();
      return value === "" ? [] : [PRINT_FORMAT[key](value)];
    });
  return [head, ...parts].join(" · ");
}
