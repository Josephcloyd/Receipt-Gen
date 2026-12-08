"use client";

import { useId, useState, type FormEvent } from "react";
import { MAX_VOID_REASON, type HistoryEntry } from "./model";

export type RowAction = "open" | "duplicate" | "next-payment";

type Props = {
  entry: HistoryEntry;
  /** True for the receipt currently in the editor. */
  isCurrent: boolean;
  onAction: (action: RowAction, entry: HistoryEntry) => void;
  /** Resolves true once the receipt is stored as void. */
  onVoid: (entry: HistoryEntry, reason: string) => Promise<boolean>;
};

function StatusBadges({ entry }: { entry: HistoryEntry }) {
  const { record, balance, remainingText } = entry;
  if (record.status === "void") return <span className="pill pill--danger">VOID</span>;
  if (!balance) return null;
  if (remainingText === null) return <span className="pill pill--ok">Fully paid</span>;
  return <span className="pill pill--warn">{remainingText} still owed</span>;
}

function VoidForm({ number, onCancel, onConfirm }: { number: string; onCancel: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  const id = useId();
  const isBlank = reason.trim() === "";

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!isBlank) onConfirm(reason);
  }

  return (
    <form className="hist__void" onSubmit={submit}>
      <label htmlFor={id} className="field__label">
        Why is receipt {number} void?
      </label>
      <input
        id={id}
        className="input"
        value={reason}
        maxLength={MAX_VOID_REASON}
        placeholder="e.g. Wrong amount, reissued as the next receipt"
        onChange={(e) => setReason(e.target.value)}
        autoFocus
      />
      <p className="field__hint">The number stays used and the receipt is kept, stamped VOID. This cannot be undone.</p>
      <div className="row">
        <button type="submit" className="btn btn--danger" aria-disabled={isBlank}>
          Void receipt
        </button>
        <button type="button" className="btn btn--ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** One receipt in the history list, with what can be done with it. */
export function HistoryRow({ entry, isCurrent, onAction, onVoid }: Props) {
  const [isVoiding, setIsVoiding] = useState(false);
  const { record, balance } = entry;
  const isIssued = record.status === "issued";
  const canPayNext = isIssued && balance !== null && balance.remaining > 0n;

  async function confirmVoid(reason: string): Promise<void> {
    // On failure the form stays open with the reason kept; the dialog shows the error.
    if (await onVoid(entry, reason)) setIsVoiding(false);
  }

  return (
    <li className={`hist__row${isIssued ? "" : " hist__row--void"}`}>
      <div className="hist__main">
        <p className="hist__title">
          <strong>{record.number}</strong> <StatusBadges entry={entry} />
          {isCurrent && <span className="pill">Open now</span>}
        </p>
        <p className="hist__meta">
          {entry.payerName || "—"} · {entry.dateText}
        </p>
        {!isIssued && <p className="hist__meta">Void: {record.voidReason}</p>}
      </div>
      <p className="hist__amount">{entry.amountText}</p>
      <div className="hist__actions">
        <button type="button" className="btn btn--link" onClick={() => onAction("open", entry)} aria-label={`Open receipt ${record.number}`}>
          Open
        </button>
        <button
          type="button"
          className="btn btn--link"
          onClick={() => onAction("duplicate", entry)}
          aria-label={`Duplicate receipt ${record.number}`}
        >
          Duplicate
        </button>
        {canPayNext && (
          <button
            type="button"
            className="btn btn--link"
            onClick={() => onAction("next-payment", entry)}
            aria-label={`Record the next payment after receipt ${record.number}`}
          >
            Next payment
          </button>
        )}
        {isIssued && !isVoiding && (
          <button
            type="button"
            className="btn btn--link btn--danger"
            onClick={() => setIsVoiding(true)}
            aria-label={`Void receipt ${record.number}`}
          >
            Void
          </button>
        )}
      </div>
      {isVoiding && <VoidForm number={record.number} onCancel={() => setIsVoiding(false)} onConfirm={confirmVoid} />}
    </li>
  );
}
