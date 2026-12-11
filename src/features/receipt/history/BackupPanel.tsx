"use client";

import { useRef, useState } from "react";
import { Checkbox, TextField } from "@/components/ui/Field";
import { saveFile } from "../export/save-file";
import { useReceiptStore } from "../store/use-receipt-store";
import {
  backupFileName,
  backupReminder,
  createBackup,
  MAX_BACKUP_BYTES,
  readBackup,
  type BackupProblem,
} from "./backup";
import type { HistoryRecord } from "./model";
import { useHistoryStore } from "./use-history-store";

type Message = { readonly text: string; readonly isError: boolean };

const PROBLEM_TEXT: Record<Exclude<BackupProblem, "needs-password">, string> = {
  "not-a-backup": "This file is not a receipt backup. Pick the file named “Receipts backup …”.",
  "newer-version": "This backup was made by a newer version of the app. Reload this page, then try again.",
  "wrong-password": "That password does not open this backup. Check it and try again.",
  damaged: "This backup file is damaged and cannot be read. Nothing was changed.",
};

const plural = (count: number): string => (count === 1 ? "1 receipt" : `${count} receipts`);

function restoredText(added: number, updated: number, skipped: number): string {
  if (added + updated === 0) return "Everything in this backup is already on this device.";
  const already = skipped > 0 ? ` ${plural(skipped)} ${skipped === 1 ? "was" : "were"} already here.` : "";
  return `Restored ${plural(added + updated)}.${already}`;
}

const newest = (records: readonly HistoryRecord[]): HistoryRecord | undefined =>
  records.reduce<HistoryRecord | undefined>((best, r) => (!best || r.issuedAt > best.issuedAt ? r : best), undefined);

/** Back up the history to a file the owner keeps, and restore it on this or another device. */
export function BackupPanel() {
  const records = useHistoryStore((s) => s.records);
  const restore = useHistoryStore((s) => s.restore);
  const lastBackupAt = useReceiptStore((s) => s.lastBackupAt);
  const fileInput = useRef<HTMLInputElement>(null);
  const [isLocking, setIsLocking] = useState(false);
  const [password, setPassword] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  /** A locked backup waiting for its password. */
  const [lockedText, setLockedText] = useState<string | null>(null);
  const [unlockPassword, setUnlockPassword] = useState("");

  const reminder = backupReminder(lastBackupAt, records.length, new Date());
  const canBackUp = records.length > 0 && !isBusy && (!isLocking || password !== "");

  async function backUp(): Promise<void> {
    if (!canBackUp) return;
    setIsBusy(true);
    setMessage(null);
    try {
      const now = new Date();
      const text = await createBackup(records, { now, password: isLocking ? password : "" });
      saveFile(new File([text], backupFileName(now), { type: "application/json" }));
      useReceiptStore.getState().setLastBackupAt(now.toISOString());
      const locked = isLocking ? ", locked with your password" : "";
      setMessage({ text: `Backup saved: ${plural(records.length)}${locked}. Keep the file somewhere safe, like Google Drive.`, isError: false });
      setPassword("");
    } catch {
      setMessage({ text: "The backup could not be made. Try again.", isError: true });
    } finally {
      setIsBusy(false);
    }
  }

  async function restoreFrom(text: string, filePassword: string): Promise<void> {
    setIsBusy(true);
    setMessage(null);
    try {
      const result = await readBackup(text, filePassword);
      if (!result.ok) {
        if (result.problem === "needs-password") {
          setLockedText(text);
        } else {
          setMessage({ text: PROBLEM_TEXT[result.problem], isError: true });
        }
        return;
      }
      setLockedText(null);
      setUnlockPassword("");
      const merged = await restore(result.records);
      if (!merged) return; // the history store shows why
      const latest = newest(result.records);
      if (latest) useReceiptStore.getState().adoptBranding(latest.draft.branding);
      setMessage({ text: restoredText(merged.added, merged.updated, merged.skipped), isError: false });
    } finally {
      setIsBusy(false);
    }
  }

  async function pickFile(file: File | undefined): Promise<void> {
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      setMessage({ text: "This file is too large to be a receipt backup.", isError: true });
      return;
    }
    try {
      await restoreFrom(await file.text(), "");
    } catch {
      setMessage({ text: "The file could not be read. Try again.", isError: true });
    }
  }

  return (
    <section className="hist__backup" aria-labelledby="hist-backup-title">
      <div className="hist__backup-head">
        <h3 id="hist-backup-title" className="hist__subheading">
          Backup
        </h3>
        {reminder && (
          <span className={`pill ${reminder.isOverdue ? "pill--warn" : "pill--ok"}`}>{reminder.text}</span>
        )}
      </div>
      <p className="field__hint">
        History lives only in this browser. Save a backup file and keep it in Google Drive, your email or a chat with
        yourself, so a lost phone does not lose your receipts. Restoring adds receipts back without doubling any.
      </p>

      <Checkbox
        label="Lock the backup with a password"
        hint={
          isLocking
            ? "You need this password to restore. If it is forgotten, the backup cannot be opened."
            : "Recommended: the file holds customer names, amounts and signatures, and anyone with an unlocked file can read it."
        }
        checked={isLocking}
        onChange={(checked) => {
          setIsLocking(checked);
          if (!checked) setPassword("");
        }}
      />
      {isLocking && (
        <TextField label="Backup password" type="password" autoComplete="new-password" value={password} onChange={setPassword} maxLength={200} />
      )}

      <div className="row">
        <button type="button" className="btn btn--primary" onClick={() => void backUp()} aria-disabled={!canBackUp}>
          {isBusy ? "Working…" : "Back up"}
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => fileInput.current?.click()} disabled={isBusy}>
          Restore from backup
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file to restore"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = ""; // picking the same file again still works
            void pickFile(file);
          }}
        />
      </div>

      {lockedText !== null && (
        <form
          className="hist__unlock"
          onSubmit={(event) => {
            event.preventDefault();
            if (unlockPassword !== "") void restoreFrom(lockedText, unlockPassword);
          }}
        >
          <TextField
            label="This backup is locked. Enter its password."
            type="password"
            autoComplete="current-password"
            value={unlockPassword}
            onChange={setUnlockPassword}
            maxLength={200}
          />
          <div className="row">
            <button type="submit" className="btn btn--primary" aria-disabled={unlockPassword === "" || isBusy}>
              Unlock and restore
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setLockedText(null);
                setUnlockPassword("");
                setMessage(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <p role="status" className={message?.isError ? "notice notice--warn" : "field__hint"}>
        {message?.text}
      </p>
    </section>
  );
}
