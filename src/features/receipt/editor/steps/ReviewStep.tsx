"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { deriveReceipt, type Issue } from "../../model/derive";
import { describePayment } from "../../model/payment";
import { useReceiptStore } from "../../store/use-receipt-store";
import { STEPS, stepForIssue } from "../steps";

type IssuesProps = {
  issues: readonly Issue[];
  onGoToStep: (index: number) => void;
};

type Props = IssuesProps & {
  onPrint: () => void;
};

function IssuesPanel({ issues, onGoToStep }: IssuesProps) {
  if (issues.length === 0) {
    return <p className="notice notice--ok">Everything required is filled in. Check the summary below.</p>;
  }
  return (
    <div className="notice notice--warn" role="alert">
      <p className="notice__title">
        {issues.length === 1 ? "1 thing to fix" : `${issues.length} things to fix`} before this receipt is ready
      </p>
      <ul className="issues">
        {issues.map((issue, i) => {
          const step = stepForIssue(issue.field);
          return (
            <li key={`${issue.field}-${i}`}>
              <span>{issue.message}</span>
              <button type="button" className="btn btn--link" onClick={() => onGoToStep(step)}>
                Fix in {STEPS[step].label}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="summary__row">
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function ReceiptSummary() {
  const draft = useReceiptStore((s) => s.draft);
  const derived = deriveReceipt(draft);
  const { details, branding, receivedBy, approvedBy } = draft;
  const { totals, money } = derived;
  const signers = [receivedBy, ...(approvedBy ? [approvedBy] : [])];

  return (
    <Section title="Check every line" description="This is exactly what will be printed. Compare it with the payment you received.">
      <dl className="summary">
        <SummaryRow label="Issued by" value={branding.businessName} />
        <SummaryRow label={details.docTitle || "Receipt"} value={details.number} />
        <SummaryRow label="Date" value={[derived.dateText, derived.timeText].filter(Boolean).join(" · ")} />
        <SummaryRow label="Received from" value={details.payerName} />
        <SummaryRow label="Payment" value={describePayment(details.paymentMethod, details.paymentDetails)} />
      </dl>

      <table className="summary-items">
        <caption className="sr-only">Items</caption>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Qty × Price</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          {derived.lines.map((line) => (
            <tr key={line.id}>
              <td>{line.description || "—"}</td>
              <td>
                {line.qtyText} × {line.unitPriceText}
              </td>
              <td>{line.amountText}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="summary summary--totals">
        <SummaryRow label="Subtotal" value={money(totals.subtotal)} />
        {totals.discount > 0n && <SummaryRow label="Discount" value={`− ${money(totals.discount)}`} />}
        {totals.vat > 0n && <SummaryRow label="VAT" value={money(totals.vat)} />}
        {totals.withholding > 0n && <SummaryRow label="Withholding tax" value={`− ${money(totals.withholding)}`} />}
        <div className="summary__row summary__row--total">
          <dt>Total</dt>
          <dd>{money(totals.total)}</dd>
        </div>
      </dl>
      <p className="sum__words">{derived.amountWords}</p>

      {signers.some((s) => !s.image) && (
        <p className="notice notice--quiet">
          {signers.filter((s) => !s.image).map((s) => s.roleLabel).join(" and ")} has no signature yet. You can still
          print and sign by hand.
        </p>
      )}
    </Section>
  );
}

function ExportPanel({ isReady, onPrint }: { isReady: boolean; onPrint: () => void }) {
  return (
    <Section
      title="Print or save"
      description={
        isReady
          ? "Your receipt is ready."
          : "Not verified yet: anything you print now carries a DRAFT watermark."
      }
    >
      <div className="row">
        <button type="button" className={`btn ${isReady ? "btn--primary" : "btn--secondary"}`} onClick={onPrint}>
          Print / Save as PDF
        </button>
      </div>
      <p className="field__hint">
        To get a PDF, choose “Save as PDF” as the printer. Set margins to “None” and turn off headers and footers for an
        exact copy.
      </p>
    </Section>
  );
}

type PendingAction = "new" | "clear";

function confirmText(action: PendingAction, keepsSignature: boolean): string {
  if (action === "clear") {
    return "Erase everything this site stored in this browser: business details, logo, my items, recent payers and any remembered signature?";
  }
  const cleared = keepsSignature ? "Payer and items are cleared" : "Payer, items and signatures are cleared";
  return `Start the next receipt? ${cleared}; your business details and my items stay.`;
}

function NextPanel() {
  const startNewReceipt = useReceiptStore((s) => s.startNewReceipt);
  const clearAll = useReceiptStore((s) => s.clearAll);
  const rememberSignature = useReceiptStore((s) => s.rememberSignature);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const lastAction = useRef<PendingAction | null>(null);
  const textId = useId();

  // Move focus into the confirmation, and back to the button that opened it.
  useEffect(() => {
    if (pending) {
      confirmRef.current?.focus();
      return;
    }
    if (lastAction.current) (lastAction.current === "new" ? newRef : clearRef).current?.focus();
  }, [pending]);

  function open(action: PendingAction): void {
    lastAction.current = action;
    setPending(action);
  }

  function confirm(): void {
    if (pending === "new") startNewReceipt();
    else clearAll();
    setPending(null);
  }

  return (
    <Section title="Next" description="Your business details stay only in this browser so the next receipt is quicker.">
      {pending ? (
        <div className="confirm" role="alertdialog" aria-label="Please confirm" aria-describedby={textId}>
          <p id={textId}>{confirmText(pending, rememberSignature)}</p>
          <div className="row">
            <button
              ref={confirmRef}
              type="button"
              className={`btn ${pending === "clear" ? "btn--danger" : "btn--primary"}`}
              onClick={confirm}
            >
              {pending === "new" ? "Start next receipt" : "Erase my data"}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="row">
          <button ref={newRef} type="button" className="btn btn--secondary" onClick={() => open("new")}>
            Start next receipt
          </button>
          <button ref={clearRef} type="button" className="btn btn--ghost btn--danger" onClick={() => open("clear")}>
            Clear my data on this device
          </button>
        </div>
      )}
    </Section>
  );
}

export function ReviewStep({ issues, onGoToStep, onPrint }: Props) {
  const verified = useReceiptStore((s) => s.verified);
  const setVerified = useReceiptStore((s) => s.setVerified);
  const hasIssues = issues.length > 0;

  return (
    <>
      <IssuesPanel issues={issues} onGoToStep={onGoToStep} />
      <ReceiptSummary />
      {!hasIssues && (
        <div className="verify">
          <Checkbox
            label="I have checked the payer, items and amounts, and this receipt is correct."
            hint="Any change after this will ask you to check again."
            checked={verified}
            onChange={setVerified}
          />
        </div>
      )}
      <ExportPanel isReady={verified && !hasIssues} onPrint={onPrint} />
      <NextPanel />
    </>
  );
}
