"use client";

import { Checkbox, SelectField, TextField } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { balanceIssues } from "../../model/balance";
import { WATERMARK_OPTIONS } from "../../model/defaults";
import type { DerivedReceipt } from "../../model/derive";
import type { Watermark } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";
import { decimalInput } from "./decimal-input";

type Props = {
  derived: DerivedReceipt;
};

/** The stamp that fits the balance: PAID once nothing is owed, PARTIAL while something is. */
const fittingStamp = (remaining: bigint): Watermark => (remaining > 0n ? "partial" : "paid");

/** Instalments, down payments and deposits: the receipt shows what is still owed. */
export function PartialPaymentSection({ derived }: Props) {
  const partial = useReceiptStore((s) => s.draft.partial);
  const watermark = useReceiptStore((s) => s.draft.layout.watermark);
  const setPartialEnabled = useReceiptStore((s) => s.setPartialEnabled);
  const updatePartial = useReceiptStore((s) => s.updatePartial);
  const updateLayout = useReceiptStore((s) => s.updateLayout);

  const { balance, money, totals } = derived;
  const issues = balanceIssues(partial, totals.total, watermark, money);
  const errorFor = (field: string): string | undefined => issues.find((issue) => issue.field === field)?.message;
  // A blank amount right after switching on is not a mistake yet.
  const totalDueError = partial.totalDue.trim() === "" ? undefined : errorFor("partial.totalDue");
  const stampIssue = errorFor("watermark");

  return (
    <Section title="Part payment" description="For instalments, down payments and deposits.">
      <Checkbox
        label="This is one payment towards a larger amount"
        hint="The items above are this payment. The receipt also shows the full amount and what is still owed."
        checked={partial.enabled}
        onChange={setPartialEnabled}
      />
      {partial.enabled && (
        <>
          <div className="grid2">
            <TextField
              label="Full amount owed"
              inputMode="decimal"
              isRequired
              value={partial.totalDue}
              error={totalDueError}
              onChange={(v) => updatePartial({ totalDue: decimalInput(v) })}
            />
            <TextField
              label="Paid before this receipt"
              hint="0 for the first payment."
              inputMode="decimal"
              value={partial.previouslyPaid}
              error={errorFor("partial.previouslyPaid")}
              onChange={(v) => updatePartial({ previouslyPaid: decimalInput(v) })}
            />
            <TextField
              label="First receipt no. (optional)"
              hint="Links this payment to the first receipt."
              value={partial.firstReceiptNo}
              onChange={(v) => updatePartial({ firstReceiptNo: v.replace(/[^A-Za-z0-9/_-]/g, "").slice(0, 30) })}
            />
            <SelectField
              label="Stamp"
              value={watermark}
              options={WATERMARK_OPTIONS}
              onChange={(next) => updateLayout({ watermark: next })}
            />
          </div>

          {balance && balance.remaining >= 0n && (
            <dl className="sum">
              <div>
                <dt>This payment</dt>
                <dd>{money(balance.thisPayment)}</dd>
              </div>
              <div className="sum__total">
                <dt>Still owed</dt>
                <dd>{balance.remaining === 0n ? "Fully paid" : money(balance.remaining)}</dd>
              </div>
            </dl>
          )}

          {stampIssue && balance && (
            <div className="notice notice--warn">
              <p>{stampIssue}</p>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => updateLayout({ watermark: fittingStamp(balance.remaining) })}
              >
                Use the {fittingStamp(balance.remaining) === "paid" ? "PAID" : "PARTIAL"} stamp
              </button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
