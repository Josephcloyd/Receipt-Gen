import type { PersistStorage, StorageValue } from "zustand/middleware";
import { isSupportedCurrency } from "@/lib/currency/currencies";
import type { ImageAsset } from "@/lib/image/types";
import { DISCOUNT_TYPES, TAX_MODES } from "@/lib/money/totals";
import { SEQUENCE_WIDTH, type GuestCounter } from "@/lib/numbering/receipt-number";
import { DEFAULT_SIGNATORY, newLineItem } from "../model/defaults";
import { MAX_RECENT_PAYERS, MAX_SAVED_ITEMS, type SavedItem, type SavedPayer } from "../model/device-lists";
import { clampPlacement } from "../model/placement";
import {
  FONT_IDS,
  LABEL_KEYS,
  PAPER_SIZES,
  PAYMENT_METHODS,
  TEMPLATES,
  WATERMARKS,
  type Branding,
  type LabelKey,
  type LineItem,
  type ReceiptDraft,
  type Signatory,
} from "../model/types";
import type { HistoryLink } from "../history/model";
import { newId } from "./ids";

/** What is kept in this browser between visits. Signatures only if the user opted in. */
export interface PersistedSnapshot {
  readonly draft: ReceiptDraft;
  readonly guestCounter: GuestCounter | null;
  readonly savedItems: readonly SavedItem[];
  readonly recentPayers: readonly SavedPayer[];
  readonly rememberPayers: boolean;
  readonly rememberSignature: boolean;
  /** Opt-in: keep a history of finished receipts on this device. */
  readonly keepHistory: boolean;
  readonly historyLink: HistoryLink | null;
  readonly lastBackupAt: string | null;
}

const isRecord =(v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isPositive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

function isImageAsset(v: unknown): v is ImageAsset {
  return (
    isRecord(v) &&
    typeof v.dataUrl === "string" &&
    /^data:image\/(png|jpeg|webp);base64,/.test(v.dataUrl) &&
    isPositive(v.width) &&
    isPositive(v.height)
  );
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/**
 * Takes each field of `base` from `patch` when it has the same type.
 * A `null` default (an optional image) only accepts a valid image.
 */
function mergeShape<T>(base: T, patch: unknown): T {
  if (base === null) return (isImageAsset(patch) ? patch : null) as T;
  if (Array.isArray(base)) return base;
  if (isRecord(base)) {
    if (!isRecord(patch)) return base;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(base)) out[key] = mergeShape(value, patch[key]);
    return out as T;
  }
  const sameType = typeof patch === typeof base && (typeof patch !== "number" || Number.isFinite(patch));
  return (sameType ? patch : base) as T;
}

function restoreLabels(raw: unknown): Branding["labels"] {
  if (!isRecord(raw)) return {};
  const entries = Object.entries(raw).filter(
    ([key, value]) => (LABEL_KEYS as readonly string[]).includes(key) && typeof value === "string",
  );
  return Object.fromEntries(entries) as Partial<Record<LabelKey, string>>;
}

function restoreBranding(base: Branding, raw: unknown): Branding {
  const merged = mergeShape(base, raw);
  return {
    ...merged,
    headerMode: oneOf(merged.headerMode, ["built", "image"], base.headerMode),
    footerMode: oneOf(merged.footerMode, ["text", "image"], base.footerMode),
    logoPosition: oneOf(merged.logoPosition, ["left", "center", "right"], base.logoPosition),
    font: oneOf(merged.font, FONT_IDS, base.font),
    accentColor: /^#[0-9a-f]{6}$/i.test(merged.accentColor) ? merged.accentColor : base.accentColor,
    labels: restoreLabels(isRecord(raw) ? raw.labels : undefined),
  };
}

function isUsableLocale(locale: string): boolean {
  try {
    return Intl.NumberFormat.supportedLocalesOf([locale]).length > 0;
  } catch {
    return false;
  }
}

function restoreItems(base: readonly LineItem[], raw: unknown): readonly LineItem[] {
  if (!Array.isArray(raw)) return base;
  return raw.filter(isRecord).map((item) => {
    const id = typeof item.id === "string" && item.id !== "" ? item.id : newId();
    return { ...mergeShape(newLineItem(id), item), id };
  });
}

/** The signature image comes back only when the user chose to remember it on this device. */
function restoreSignatory(base: Signatory, raw: unknown, keepImage: boolean): Signatory {
  const merged = mergeShape(base, raw);
  return { ...merged, image: keepImage ? merged.image : null, placement: clampPlacement(merged.placement) };
}

/**
 * Saves from before signatures became optional always printed them: keep them on
 * for anyone who had actually signed or added a second signer.
 */
function restoreShowSignatures(rawLayout: unknown, receivedBy: Signatory, approvedBy: Signatory | null): boolean {
  const chosen = isRecord(rawLayout) ? rawLayout.showSignatures : undefined;
  if (typeof chosen === "boolean") return chosen;
  return receivedBy.image !== null || approvedBy !== null;
}

/** Rebuilds a draft from untrusted saved data; signature images only when `keepSignatures`. */
export function restoreDraft(base: ReceiptDraft, raw: unknown, keepSignatures: boolean): ReceiptDraft {
  const p = isRecord(raw) ? raw : {};
  const details = mergeShape(base.details, p.details);
  const totals = mergeShape(base.totals, p.totals);
  const layout = mergeShape(base.layout, p.layout);
  const receivedBy = restoreSignatory(base.receivedBy, p.receivedBy, keepSignatures);
  const approvedBy = isRecord(p.approvedBy)
    ? restoreSignatory({ ...DEFAULT_SIGNATORY, roleLabel: "Approved by" }, p.approvedBy, keepSignatures)
    : null;
  return {
    branding: restoreBranding(base.branding, p.branding),
    details: {
      ...details,
      currency: isSupportedCurrency(details.currency) ? details.currency : base.details.currency,
      locale: isUsableLocale(details.locale) ? details.locale : base.details.locale,
      paymentMethod: oneOf(details.paymentMethod, PAYMENT_METHODS, base.details.paymentMethod),
    },
    items: restoreItems(base.items, p.items),
    totals: {
      ...totals,
      taxMode: oneOf(totals.taxMode, TAX_MODES, base.totals.taxMode),
      discountType: oneOf(totals.discountType, DISCOUNT_TYPES, base.totals.discountType),
    },
    partial: mergeShape(base.partial, p.partial),
    receivedBy,
    approvedBy,
    layout: {
      ...layout,
      showSignatures: restoreShowSignatures(p.layout, receivedBy, approvedBy),
      template: oneOf(layout.template, TEMPLATES, base.layout.template),
      paperSize: oneOf(layout.paperSize, PAPER_SIZES, base.layout.paperSize),
      watermark: oneOf(layout.watermark, WATERMARKS, base.layout.watermark),
    },
  };
}

/** Older saves also held a year and month; their count simply carries on. */
function restoreCounter(raw: unknown): GuestCounter | null {
  if (!isRecord(raw)) return null;
  const { seq, width } = raw;
  const isInt = (v: unknown, min: number, max: number): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
  if (!isInt(seq, 0, 999_999_999)) return null;
  return { seq, width: isInt(width, SEQUENCE_WIDTH, 9) ? width : SEQUENCE_WIDTH };
}

function restoreSavedItems(raw: unknown): readonly SavedItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((item) => mergeShape<SavedItem>({ id: "", description: "", unitPrice: "" }, item))
    .filter((item) => item.description.trim() !== "")
    .map((item) => (item.id === "" ? { ...item, id: newId() } : item))
    .slice(0, MAX_SAVED_ITEMS);
}

function restoreRecentPayers(raw: unknown): readonly SavedPayer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((payer) => mergeShape<SavedPayer>({ name: "", address: "", tin: "" }, payer))
    .filter((payer) => payer.name.trim() !== "")
    .slice(0, MAX_RECENT_PAYERS);
}

/**
 * Saved data is untrusted (old versions, other tabs, hand edits): every field
 * is checked against the current shape, and anything invalid gets the default.
 */
export function restoreSnapshot(raw: unknown, fallback: PersistedSnapshot): PersistedSnapshot {
  const p = isRecord(raw) ? raw : {};
  const rememberSignature = p.rememberSignature === true;
  const rememberPayers = typeof p.rememberPayers === "boolean" ? p.rememberPayers : fallback.rememberPayers;
  return {
    draft: restoreDraft(fallback.draft, p.draft, rememberSignature),
    guestCounter: restoreCounter(p.guestCounter),
    savedItems: restoreSavedItems(p.savedItems),
    recentPayers: rememberPayers ? restoreRecentPayers(p.recentPayers) : [],
    rememberPayers,
    rememberSignature,
    keepHistory: p.keepHistory === true,
    historyLink: restoreHistoryLink(p.historyLink),
    lastBackupAt: typeof p.lastBackupAt === "string" && !Number.isNaN(Date.parse(p.lastBackupAt)) ? p.lastBackupAt : null,
  };
}

function restoreHistoryLink(raw: unknown): HistoryLink | null {
  if (!isRecord(raw)) return null;
  const { id, number, isVoid } = raw;
  const isShortText = (v: unknown): v is string => typeof v === "string" && v !== "" && v.length <= 100;
  return isShortText(id) && isShortText(number) && typeof isVoid === "boolean" ? { id, number, isVoid } : null;
}

/**
 * localStorage adapter that writes at most once per `delayMs` (dragging a
 * signature must not serialise megabytes of logo on every frame), never
 * throws, and retries with `slim(state)` when the quota is exceeded.
 */
export function createDebouncedStorage<S>(delayMs: number, slim?: (state: S) => S): PersistStorage<S> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { name: string; value: StorageValue<S> } | null = null;

  const flush = (): void => {
    timer = null;
    const job = pending;
    pending = null;
    if (!job) return;
    try {
      window.localStorage.setItem(job.name, JSON.stringify(job.value));
    } catch {
      if (!slim) return;
      try {
        window.localStorage.setItem(job.name, JSON.stringify({ ...job.value, state: slim(job.value.state) }));
      } catch {
        // Storage is full or disabled: the receipt keeps working, it just isn't remembered.
      }
    }
  };

  if (typeof window !== "undefined") window.addEventListener("pagehide", flush);

  return {
    getItem: (name) => {
      try {
        const raw = window.localStorage.getItem(name);
        return raw === null ? null : (JSON.parse(raw) as StorageValue<S>);
      } catch {
        return null; // blocked storage or unreadable JSON: start fresh
      }
    },
    setItem: (name, value) => {
      pending = { name, value };
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    removeItem: (name) => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pending = null;
      try {
        window.localStorage.removeItem(name);
      } catch {
        // Storage disabled: there is nothing stored to remove.
      }
    },
  };
}
