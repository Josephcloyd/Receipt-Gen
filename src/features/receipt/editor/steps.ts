export const STEPS = [
  { id: "branding", label: "Branding" },
  { id: "details", label: "Details" },
  { id: "items", label: "Items & Totals" },
  { id: "signature", label: "Signature" },
  { id: "review", label: "Review & Export" },
] as const;

export type StepId = (typeof STEPS)[number]["id"];

const indexOf = (id: StepId): number => STEPS.findIndex((step) => step.id === id);

const FIELD_STEP: Readonly<Record<string, StepId>> = {
  businessName: "branding",
  number: "details",
  date: "details",
  payerName: "details",
  items: "items",
  discountValue: "items",
  taxRate: "items",
  withholdingRate: "items",
  total: "items",
  partial: "items",
  // The only stamp issues come from partial payments, which are set up (with their stamp) on that step.
  watermark: "items",
};

/** The wizard step where an issue from `findIssues` can be fixed. */
export function stepForIssue(field: string): number {
  const root = field.split(".")[0];
  return indexOf(FIELD_STEP[root] ?? "review");
}
