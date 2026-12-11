"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TextField } from "@/components/ui/Field";
import { saveFile } from "../export/save-file";
import { todayIso } from "../model/defaults";
import type { ReceiptDraft } from "../model/types";
import { newId } from "../store/ids";
import { useReceiptStore } from "../store/use-receipt-store";
import { backupReminder } from "./backup";
import { BackupPanel } from "./BackupPanel";
import { HistoryRow, type RowAction } from "./HistoryRow";
import {
  duplicateDraft,
  linkOf,
  nextPaymentDraft,
  periodTotals,
  searchEntries,
  summarizeAll,
  toCsv,
  type CurrencyTotal,
  type HistoryEntry,
} from "./model";
import { useHistoryStore } from "./use-history-store";
import "./history.css";

export type LoadedKind = "opened" | "started" | "next-payment";

type Props = {
  onClose: () => void;
  /** A receipt from history is now in the editor. */
  onLoaded: (kind: LoadedKind) => void;
};

/** Long histories render the newest rows; search narrows the rest down. */
const MAX_ROWS = 50;

type Pending = { readonly text: string; readonly run: () => void };

const hasUnsavedWork = (draft: ReceiptDraft): boolean =>
  draft.details.payerName.trim() !== "" || draft.items.some((item) => item.description.trim() !== "");

function Totals({ label, totals }: { label: string; totals: readonly CurrencyTotal[] }) {
  const text = totals.length === 0 ? "Nothing yet" : totals.map((t) => `${t.text} (${t.count})`).join(" · ");
  return (
    <div className="hist__total">
      <dt>{label}</dt>
      <dd>{text}</dd>
    </div>
  );
}

function OptIn({ onTurnOn }: { onTurnOn: () => void }) {
  return (
    <div className="hist__optin">
      <p>
        Keep a copy of every finished receipt in this browser: search it, send it again, duplicate it, void it with a
        reason, and see today&apos;s and this month&apos;s totals.
      </p>
      <p className="field__hint">
        Copies include signatures. They stay on this device only and are never uploaded. Clearing your browser data
        erases them, so make a backup now and then.
      </p>
      <p className="field__hint">Moving from another phone? Turn on history, then choose Restore from backup.</p>
      <button type="button" className="btn btn--primary" onClick={onTurnOn}>
        Turn on history
      </button>
    </div>
  );
}

/** Mounted only while open, so nothing (a half-made confirmation, the list) outlives a visit. */
export function HistoryDialog({ onClose, onLoaded }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keepHistory = useReceiptStore((s) => s.keepHistory);
  const historyLink = useReceiptStore((s) => s.historyLink);
  const lastBackupAt = useReceiptStore((s) => s.lastBackupAt);
  const { status, records, error, load, voidReceipt, erase } = useHistoryStore();
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const today = todayIso();
  const entries = useMemo(() => summarizeAll(records), [records]);
  const found = searchEntries(entries, query);
  const totals = periodTotals(entries, today);
  const reminder = backupReminder(lastBackupAt, records.length, new Date());

  function turnOn(): void {
    useReceiptStore.getState().setKeepHistory(true);
    void load();
  }

  /**
   * Puts a receipt in the editor, first asking if that would throw away work:
   * anything typed that is not exactly the copy kept in history.
   */
  function confirmReplace(question: string, run: () => void): void {
    const { draft, historyLink: link } = useReceiptStore.getState();
    const isKept = link !== null && records.some((record) => record.id === link.id && record.draft === draft);
    if (!isKept && hasUnsavedWork(draft)) {
      setPending({ text: `${question} Your current receipt has changes that are not in history, and will be replaced.`, run });
    } else {
      run();
    }
  }

  function act(action: RowAction, entry: HistoryEntry): void {
    const { record } = entry;
    const store = useReceiptStore.getState();
    if (action === "open") {
      confirmReplace(`Open receipt ${record.number}?`, () => {
        store.openFromHistory(record.draft, linkOf(record));
        onLoaded("opened");
      });
      return;
    }
    const draft =
      action === "duplicate" ? duplicateDraft(record, newId, today) : nextPaymentDraft(record, newId, today);
    if (!draft) return;
    const verb = action === "duplicate" ? `Duplicate receipt ${record.number}?` : `Record the next payment after ${record.number}?`;
    confirmReplace(verb, () => {
      store.startFrom(draft);
      onLoaded(action === "duplicate" ? "started" : "next-payment");
    });
  }

  async function voidEntry(entry: HistoryEntry, reason: string): Promise<boolean> {
    const isVoided = await voidReceipt(entry.record.id, reason);
    const link = useReceiptStore.getState().historyLink;
    if (isVoided && link?.id === entry.record.id) useReceiptStore.getState().setHistoryLink({ ...link, isVoid: true });
    return isVoided;
  }

  function downloadCsv(): void {
    if (found.length === 0) return;
    const csv = toCsv(found);
    void saveFile(new File([csv], `Receipt history ${today}.csv`, { type: "text/csv;charset=utf-8" }));
  }

  function turnOff(): void {
    setPending({
      text: `Turn off history and delete ${records.length === 1 ? "the 1 receipt" : `all ${records.length} receipts`} kept on this device?`,
      run: () => {
        // History stays on (with an error shown) if the receipts could not be deleted.
        void erase().then((isErased) => {
          if (isErased) useReceiptStore.getState().setKeepHistory(false);
        });
      },
    });
  }

  const shown = found.slice(0, MAX_ROWS);

  return (
    <dialog ref={dialogRef} className="hist" aria-labelledby="hist-title" onClose={onClose}>
      <div className="hist__head">
        <h2 id="hist-title" className="hist__heading">
          Receipt history
        </h2>
        <button type="button" className="btn btn--ghost" onClick={onClose}>
          Close
        </button>
      </div>

      {pending && (
        <div className="confirm" role="alertdialog" aria-label="Please confirm">
          <p>{pending.text}</p>
          <div className="row">
            <button
              type="button"
              className="btn btn--primary"
              autoFocus
              onClick={() => {
                pending.run();
                setPending(null);
              }}
            >
              Yes, continue
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="notice notice--warn" role="alert">
          {error}
        </p>
      )}

      {!keepHistory ? (
        <OptIn onTurnOn={turnOn} />
      ) : (
        <>
          <dl className="hist__totals">
            <Totals label="Today" totals={totals.today} />
            <Totals label="This month" totals={totals.month} />
          </dl>
          {reminder?.isOverdue && (
            <p className="notice notice--quiet hist__nudge">
              {reminder.text} <a href="#hist-backup-title">Back up now</a> so a lost phone does not lose your receipts.
            </p>
          )}
          <div className="hist__tools">
            <TextField label="Search" hint="Receipt no., name, date or amount" value={query} onChange={setQuery} />
            <button type="button" className="btn btn--secondary" onClick={downloadCsv} aria-disabled={found.length === 0}>
              Download CSV
            </button>
          </div>

          {status === "loading" && <p className="field__hint">Loading your receipts…</p>}
          {status === "ready" && records.length === 0 && (
            <p className="field__hint">No receipts yet. Each receipt you send, download or print from now on appears here.</p>
          )}
          {records.length > 0 && found.length === 0 && <p className="field__hint">No receipt matches “{query}”.</p>}

          <ul className="hist__list" aria-label="Receipts, newest first">
            {shown.map((entry) => (
              <HistoryRow
                key={entry.record.id}
                entry={entry}
                isCurrent={historyLink?.id === entry.record.id}
                onAction={act}
                onVoid={voidEntry}
              />
            ))}
          </ul>
          {found.length > shown.length && (
            <p className="field__hint">
              Showing the newest {shown.length} of {found.length}. Search to find older receipts. Download CSV saves all{" "}
              {found.length}.
            </p>
          )}

          <BackupPanel />

          <div className="hist__foot">
            <button type="button" className="btn btn--ghost btn--danger" onClick={turnOff}>
              Turn off history
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
