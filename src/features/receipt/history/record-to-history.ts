"use client";

import type { ReceiptDraft } from "../model/types";
import { useReceiptStore, type ReceiptState } from "../store/use-receipt-store";
import { useHistoryStore } from "./use-history-store";

/**
 * Keeps the finished receipt in the on-device history (when the user turned it on)
 * and links the editor to that record, so sending it again updates the same entry.
 * Pass the exact draft that was downloaded, sent or printed (it must have been ready):
 * the user may have edited the editor's copy while the file was being made.
 */
export async function recordToHistory(issued: ReceiptDraft): Promise<void> {
  const { keepHistory, historyLink } = useReceiptStore.getState();
  if (!keepHistory) return;
  const link = await useHistoryStore.getState().record(issued, historyLink);
  const current = useReceiptStore.getState();
  // The user may have moved on to another receipt while this was being saved.
  if (link && current.draft.details.number.trim().toLowerCase() === link.number.toLowerCase()) {
    current.setHistoryLink(link);
  }
}

type VoidMarkInput = Pick<ReceiptState, "draft" | "historyLink">;

/** A voided receipt re-opened from history is stamped VOID, so it can't pass as valid. */
export const isVoidMarkShown = ({ draft, historyLink }: VoidMarkInput): boolean =>
  historyLink !== null && historyLink.isVoid && historyLink.number.toLowerCase() === draft.details.number.trim().toLowerCase();
