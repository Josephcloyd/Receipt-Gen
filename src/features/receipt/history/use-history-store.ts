"use client";

import { create } from "zustand";
import type { ReceiptDraft } from "../model/types";
import { newId } from "../store/ids";
import { mergeRecords, type MergeResult } from "./backup";
import { eraseRecords, isHistorySupported, loadRecords, saveRecord, saveRecords } from "./history-db";
import { linkOf, recordIssued, voidRecord, type HistoryLink, type HistoryRecord } from "./model";

export type HistoryStatus = "idle" | "loading" | "ready" | "unavailable";

export interface HistoryState {
  readonly status: HistoryStatus;
  /** Newest first. */
  readonly records: readonly HistoryRecord[];
  /** A user-facing message when the last save or load failed. */
  readonly error: string | null;
}

export interface HistoryActions {
  load(): Promise<void>;
  /** Stores a finished receipt; returns the link to keep on the editor, or null if nothing was stored. */
  record(draft: ReceiptDraft, link: HistoryLink | null): Promise<HistoryLink | null>;
  /** True once the receipt is stored as void. */
  voidReceipt(id: string, reason: string): Promise<boolean>;
  /** True once nothing is left on the device. */
  erase(): Promise<boolean>;
  /** Adds receipts from a backup (never deleting or doubling); null if they could not be stored. */
  restore(records: readonly HistoryRecord[]): Promise<MergeResult | null>;
}

const SAVE_FAILED = "This receipt could not be added to the history on this device. Your receipt itself is fine.";
const LOAD_FAILED = "The receipt history on this device could not be opened (private browsing can block it).";
const RESTORE_FAILED = "The backup could not be added to this device's history. Nothing was changed. Try again.";
const ERASE_FAILED = "The history could not be erased. Try again, or clear this site's data in your browser settings.";

/** The list with these records added or replaced, newest first. */
const withRecords = (records: readonly HistoryRecord[], changed: readonly HistoryRecord[]): readonly HistoryRecord[] => {
  const ids = new Set(changed.map((r) => r.id));
  return [...changed, ...records.filter((r) => !ids.has(r.id))].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
};

/**
 * Loads, saves and erases run one at a time, each seeing the result of the one
 * before: two quick taps on Send cannot store the same receipt twice, and an
 * erase cannot be undone by a save that was still in flight.
 */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export const useHistoryStore = create<HistoryState & HistoryActions>()((set, get) => ({
  status: "idle",
  records: [],
  error: null,

  load: () =>
    inTurn(async () => {
      if (!isHistorySupported()) {
        set({ status: "unavailable", error: LOAD_FAILED });
        return;
      }
      set({ status: "loading", error: null });
      try {
        set({ status: "ready", records: await loadRecords() });
      } catch {
        set({ status: "unavailable", error: LOAD_FAILED });
      }
    }),

  record: (draft, link) =>
    inTurn(async () => {
      const record = recordIssued(get().records, draft, link, newId(), new Date());
      if (!record) return null;
      try {
        await saveRecord(record);
      } catch {
        set({ error: SAVE_FAILED });
        return null;
      }
      set((s) => ({ records: withRecords(s.records, [record]), error: null }));
      return linkOf(record);
    }),

  voidReceipt: (id, reason) =>
    inTurn(async () => {
      const record = get().records.find((r) => r.id === id);
      if (!record || record.status === "void" || reason.trim() === "") return false;
      const voided = voidRecord(record, reason, new Date());
      try {
        await saveRecord(voided);
      } catch {
        set({ error: SAVE_FAILED });
        return false;
      }
      set((s) => ({ records: withRecords(s.records, [voided]), error: null }));
      return true;
    }),

  restore: (incoming) =>
    inTurn(async () => {
      const merged = mergeRecords(get().records, incoming);
      try {
        await saveRecords(merged.toSave);
      } catch {
        set({ error: RESTORE_FAILED });
        return null;
      }
      set((s) => ({ records: withRecords(s.records, merged.toSave), error: null }));
      return merged;
    }),

  erase: () =>
    inTurn(async () => {
      if (isHistorySupported()) {
        try {
          await eraseRecords();
        } catch {
          set({ error: ERASE_FAILED });
          return false;
        }
      }
      set({ records: [], error: null });
      return true;
    }),
}));
