"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { nextGuestNumber, type GuestCounter } from "@/lib/numbering/receipt-number";
import { createDefaultDraft, DEFAULT_SIGNATORY, newLineItem } from "../model/defaults";
import {
  addSavedItemToReceipt,
  upsertRecentPayer,
  upsertSavedItem,
  type SavedItem,
  type SavedPayer,
} from "../model/device-lists";
import type {
  Branding,
  Layout,
  LineItem,
  PaymentDetails,
  ReceiptDetails,
  ReceiptDraft,
  Signatory,
  TotalsSettings,
} from "../model/types";
import { newId } from "./ids";
import { createDebouncedStorage, restoreSnapshot, type PersistedSnapshot } from "./persistence";

export type SignatoryRole = "receivedBy" | "approvedBy";

export interface ReceiptState {
  readonly draft: ReceiptDraft;
  /** The user ticked "I've checked this receipt". Any later edit clears it. */
  readonly verified: boolean;
  readonly guestCounter: GuestCounter | null;
  /** The user's own price list, kept on this device. */
  readonly savedItems: readonly SavedItem[];
  /** People receipts were issued to, newest first (only while rememberPayers is on). */
  readonly recentPayers: readonly SavedPayer[];
  readonly rememberPayers: boolean;
  /** Opt-in: keep signature images on this device between visits. */
  readonly rememberSignature: boolean;
}

export interface ReceiptActions {
  updateBranding(patch: Partial<Branding>): void;
  updateDetails(patch: Partial<ReceiptDetails>): void;
  updatePaymentDetails(patch: Partial<PaymentDetails>): void;
  updateTotals(patch: Partial<TotalsSettings>): void;
  updateLayout(patch: Partial<Layout>): void;
  addItem(): void;
  updateItem(id: string, patch: Partial<Omit<LineItem, "id">>): void;
  removeItem(id: string): void;
  moveItem(id: string, offset: -1 | 1): void;
  updateSignatory(role: SignatoryRole, patch: Partial<Signatory>): void;
  setApprovedByEnabled(enabled: boolean): void;
  setVerified(verified: boolean): void;
  assignNextNumber(): void;
  /** Start the next receipt: keeps branding and layout, clears the rest, numbers it. */
  startNewReceipt(): void;
  /** Forget everything stored on this device. */
  clearAll(): void;

  saveItemToList(itemId: string): void;
  addSavedItem(savedId: string): void;
  removeSavedItem(savedId: string): void;
  /** Remember the current payer (called when a receipt is printed or finished). */
  recordPayer(): void;
  applyPayer(payer: SavedPayer): void;
  forgetPayer(name: string): void;
  setRememberPayers(remember: boolean): void;
  setRememberSignature(remember: boolean): void;
}

/** Applies an edit to the draft and clears verification (the user must re-check). */
type DraftEdit = (draft: ReceiptDraft) => ReceiptDraft;

export function moveInArray<T>(items: readonly T[], index: number, offset: number): readonly T[] {
  const target = index + offset;
  if (index < 0 || target < 0 || target >= items.length) return items;
  const copy = [...items];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

/** Signature images stay out of storage unless the user opted in to remembering them. */
const withoutSignatures = (draft: ReceiptDraft): ReceiptDraft => ({
  ...draft,
  receivedBy: { ...draft.receivedBy, image: null },
  approvedBy: draft.approvedBy ? { ...draft.approvedBy, image: null } : null,
});

const withoutImages = (draft: ReceiptDraft): ReceiptDraft => ({
  ...draft,
  branding: { ...draft.branding, logo: null, headerImage: null, footerImage: null },
});

/** Writes are batched; a full quota retries without the branding images. */
const storage = createDebouncedStorage<PersistedSnapshot>(400, (snapshot) => ({
  ...snapshot,
  draft: withoutImages(snapshot.draft),
}));

export const useReceiptStore = create<ReceiptState & ReceiptActions>()(
  persist(
    (set) => {
      const edit = (fn: DraftEdit): void => {
        set((s) => ({ draft: fn(s.draft), verified: false }));
      };
      const withPayerRecorded = (s: ReceiptState): readonly SavedPayer[] => {
        const { payerName: name, payerAddress: address, payerTin: tin } = s.draft.details;
        return s.rememberPayers ? upsertRecentPayer(s.recentPayers, { name, address, tin }) : s.recentPayers;
      };

      return {
        draft: createDefaultDraft(newId),
        verified: false,
        guestCounter: null,
        savedItems: [],
        recentPayers: [],
        rememberPayers: true,
        rememberSignature: false,

        updateBranding: (patch) => edit((d) => ({ ...d, branding: { ...d.branding, ...patch } })),
        updateDetails: (patch) => edit((d) => ({ ...d, details: { ...d.details, ...patch } })),
        updatePaymentDetails: (patch) =>
          edit((d) => ({
            ...d,
            details: { ...d.details, paymentDetails: { ...d.details.paymentDetails, ...patch } },
          })),
        updateTotals: (patch) => edit((d) => ({ ...d, totals: { ...d.totals, ...patch } })),
        updateLayout: (patch) => edit((d) => ({ ...d, layout: { ...d.layout, ...patch } })),

        addItem: () => edit((d) => ({ ...d, items: [...d.items, newLineItem(newId())] })),
        updateItem: (id, patch) =>
          edit((d) => ({ ...d, items: d.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) })),
        removeItem: (id) => edit((d) => ({ ...d, items: d.items.filter((item) => item.id !== id) })),
        moveItem: (id, offset) =>
          edit((d) => ({ ...d, items: moveInArray(d.items, d.items.findIndex((item) => item.id === id), offset) })),

        updateSignatory: (role, patch) =>
          edit((d) => {
            const current = d[role] ?? { ...DEFAULT_SIGNATORY, roleLabel: "Approved by" };
            return { ...d, [role]: { ...current, ...patch } };
          }),
        setApprovedByEnabled: (enabled) =>
          edit((d) => ({ ...d, approvedBy: enabled ? { ...DEFAULT_SIGNATORY, roleLabel: "Approved by" } : null })),

        setVerified: (verified) => set({ verified }),

        assignNextNumber: () =>
          set((s) => {
            const date = new Date(`${s.draft.details.date}T00:00:00`);
            const when = Number.isNaN(date.getTime()) ? new Date() : date;
            const { number, counter } = nextGuestNumber(s.guestCounter, s.draft.branding.numberPrefix, when);
            return {
              draft: { ...s.draft, details: { ...s.draft.details, number } },
              guestCounter: counter,
              verified: false,
            };
          }),

        startNewReceipt: () =>
          set((s) => {
            const fresh = createDefaultDraft(newId);
            const keepSignature = s.rememberSignature;
            const { number, counter } = nextGuestNumber(s.guestCounter, s.draft.branding.numberPrefix, new Date());
            const keep = s.draft;
            return {
              draft: {
                ...fresh,
                branding: keep.branding,
                layout: keep.layout,
                totals: { ...fresh.totals, taxMode: keep.totals.taxMode, taxRate: keep.totals.taxRate },
                details: { ...fresh.details, number, currency: keep.details.currency, locale: keep.details.locale, docTitle: keep.details.docTitle },
                receivedBy: keepSignature
                  ? keep.receivedBy
                  : { ...keep.receivedBy, image: null, placement: DEFAULT_SIGNATORY.placement },
                approvedBy: keep.approvedBy && !keepSignature ? { ...keep.approvedBy, image: null } : keep.approvedBy,
              },
              guestCounter: counter,
              recentPayers: withPayerRecorded(s),
              verified: false,
            };
          }),

        clearAll: () => {
          set({
            draft: createDefaultDraft(newId),
            verified: false,
            guestCounter: null,
            savedItems: [],
            recentPayers: [],
            rememberPayers: true,
            rememberSignature: false,
          });
          // remove the saved copy rather than storing a blank one
          void useReceiptStore.persist.clearStorage();
        },

        saveItemToList: (itemId) =>
          set((s) => {
            const item = s.draft.items.find((line) => line.id === itemId);
            return item ? { savedItems: upsertSavedItem(s.savedItems, item, newId()) } : {};
          }),
        addSavedItem: (savedId) => {
          const saved = useReceiptStore.getState().savedItems.find((entry) => entry.id === savedId);
          if (saved) edit((d) => ({ ...d, items: addSavedItemToReceipt(d.items, saved, newId()) }));
        },
        removeSavedItem: (savedId) => set((s) => ({ savedItems: s.savedItems.filter((entry) => entry.id !== savedId) })),

        recordPayer: () => set((s) => ({ recentPayers: withPayerRecorded(s) })),
        applyPayer: (payer) =>
          edit((d) => ({
            ...d,
            details: { ...d.details, payerName: payer.name, payerAddress: payer.address, payerTin: payer.tin },
          })),
        forgetPayer: (name) =>
          set((s) => ({ recentPayers: s.recentPayers.filter((payer) => payer.name.toLowerCase() !== name.toLowerCase()) })),
        setRememberPayers: (remember) =>
          set((s) => ({ rememberPayers: remember, recentPayers: remember ? s.recentPayers : [] })),
        setRememberSignature: (remember) => set({ rememberSignature: remember }),
      };
    },
    {
      name: "urg-guest-receipt",
      version: 1,
      storage,
      skipHydration: true,
      partialize: (s): PersistedSnapshot => ({
        draft: s.rememberSignature ? s.draft : withoutSignatures(s.draft),
        guestCounter: s.guestCounter,
        savedItems: s.savedItems,
        recentPayers: s.rememberPayers ? s.recentPayers : [],
        rememberPayers: s.rememberPayers,
        rememberSignature: s.rememberSignature,
      }),
      merge: (persisted, current) => ({ ...current, ...restoreSnapshot(persisted, current) }),
    },
  ),
);
