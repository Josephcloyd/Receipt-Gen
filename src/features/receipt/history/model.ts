import { formatMoney } from "@/lib/currency/currencies";
import { formatMinor } from "@/lib/money/decimal";
import { NO_PARTIAL_PAYMENT, type Balance } from "../model/balance";
import { EMPTY_PAYMENT_DETAILS, PAYMENT_METHOD_LABELS } from "../model/defaults";
import { deriveReceipt, type Issue } from "../model/derive";
import type { ReceiptDraft } from "../model/types";

export type RecordStatus = "issued" | "void";

/** A finished receipt kept on this device (opt-in). Voided receipts keep their number. */
export interface HistoryRecord {
  readonly id: string;
  readonly number: string;
  /** ISO timestamps. */
  readonly issuedAt: string;
  readonly updatedAt: string;
  readonly status: RecordStatus;
  readonly voidReason: string;
  readonly voidedAt: string;
  readonly draft: ReceiptDraft;
}

/** Which history record the receipt in the editor was issued as, or opened from. */
export interface HistoryLink {
  readonly id: string;
  readonly number: string;
  readonly isVoid: boolean;
}

/** A record plus what the history list shows and searches. */
export interface HistoryEntry {
  readonly record: HistoryRecord;
  readonly date: string;
  readonly dateText: string;
  readonly payerName: string;
  readonly currency: string;
  readonly total: bigint;
  readonly amountText: string;
  readonly balance: Balance | null;
  /** What is still owed after this payment, formatted; null when nothing is. */
  readonly remainingText: string | null;
  /** Lower-case text the search box looks in. */
  readonly haystack: string;
}

export interface CurrencyTotal {
  readonly currency: string;
  readonly total: bigint;
  readonly count: number;
  readonly text: string;
}

export const MAX_VOID_REASON = 200;

const sameNumber = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export const linkOf = (record: HistoryRecord): HistoryLink => ({
  id: record.id,
  number: record.number,
  isVoid: record.status === "void",
});

/**
 * The record to store when a ready receipt is downloaded, sent or printed.
 * A number is stored once: sending the same receipt again updates its record
 * (a clash with another receipt is blocked before it can be sent), and a
 * voided receipt is never recorded again.
 */
export function recordIssued(
  records: readonly HistoryRecord[],
  draft: ReceiptDraft,
  link: HistoryLink | null,
  id: string,
  now: Date,
): HistoryRecord | null {
  const number = draft.details.number.trim();
  const stamp = now.toISOString();
  const linked = link ? records.find((record) => record.id === link.id && sameNumber(record.number, number)) : undefined;
  const existing = linked ?? records.find((record) => sameNumber(record.number, number));
  if (existing) {
    return existing.status === "void" ? null : { ...existing, draft, updatedAt: stamp };
  }
  return { id, number, issuedAt: stamp, updatedAt: stamp, status: "issued", voidReason: "", voidedAt: "", draft };
}

export function voidRecord(record: HistoryRecord, reason: string, now: Date): HistoryRecord {
  return {
    ...record,
    status: "void",
    voidReason: reason.trim().slice(0, MAX_VOID_REASON),
    voidedAt: now.toISOString(),
  };
}

export function summarize(record: HistoryRecord): HistoryEntry {
  const derived = deriveReceipt(record.draft);
  const { details } = record.draft;
  const amountText = derived.money(derived.totals.total);
  const haystack = [record.number, details.payerName, details.date, derived.dateText, amountText, formatMinor(derived.totals.total)]
    .join(" ")
    .toLowerCase();
  return {
    record,
    date: details.date,
    dateText: derived.dateText,
    payerName: details.payerName,
    currency: details.currency,
    total: derived.totals.total,
    amountText,
    balance: derived.balance,
    remainingText: derived.balance && derived.balance.remaining > 0n ? derived.money(derived.balance.remaining) : null,
    haystack,
  };
}

/** Summaries for the list; a record that cannot be read is left out rather than breaking the list. */
export function summarizeAll(records: readonly HistoryRecord[]): readonly HistoryEntry[] {
  return records.flatMap((record) => {
    try {
      return [summarize(record)];
    } catch {
      return [];
    }
  });
}

/** Matches number, payer, date ("2026-12-01" or "December") or amount ("1,500" finds ₱1,500.50). */
export function searchEntries(entries: readonly HistoryEntry[], query: string): readonly HistoryEntry[] {
  const q = query.trim().toLowerCase();
  if (q === "") return entries;
  const withoutCommas = q.replace(/,/g, "");
  return entries.filter((entry) => entry.haystack.includes(q) || entry.haystack.includes(withoutCommas));
}

function sumByCurrency(entries: readonly HistoryEntry[]): readonly CurrencyTotal[] {
  const groups = new Map<string, { total: bigint; count: number; locale: string }>();
  for (const entry of entries) {
    const group = groups.get(entry.currency) ?? { total: 0n, count: 0, locale: entry.record.draft.details.locale };
    groups.set(entry.currency, { ...group, total: group.total + entry.total, count: group.count + 1 });
  }
  return Array.from(groups, ([currency, group]) => ({
    currency,
    total: group.total,
    count: group.count,
    text: formatMoney(group.total, currency, group.locale),
  }));
}

/** Money received today and this month (by receipt date), per currency. Voided receipts don't count. */
export function periodTotals(
  entries: readonly HistoryEntry[],
  today: string,
): { today: readonly CurrencyTotal[]; month: readonly CurrencyTotal[] } {
  const issued = entries.filter((entry) => entry.record.status === "issued");
  return {
    today: sumByCurrency(issued.filter((entry) => entry.date === today)),
    month: sumByCurrency(issued.filter((entry) => entry.date.slice(0, 7) === today.slice(0, 7))),
  };
}

/** Quotes a CSV cell, and defuses text a spreadsheet would run as a formula. */
function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const CSV_HEADER = [
  "Receipt no.",
  "Date",
  "Title",
  "Received from",
  "Payer TIN",
  "Currency",
  "Amount",
  "Payment method",
  "Status",
  "Void reason",
  "Amount owed",
  "Paid before",
  "Balance remaining",
  "First receipt no.",
  "Recorded at",
];

function csvRow(entry: HistoryEntry): readonly string[] {
  const { record, balance } = entry;
  const { details, partial } = record.draft;
  return [
    record.number,
    entry.date,
    details.docTitle,
    details.payerName,
    details.payerTin,
    entry.currency,
    formatMinor(entry.total),
    PAYMENT_METHOD_LABELS[details.paymentMethod],
    record.status === "void" ? "Void" : "Issued",
    record.voidReason,
    balance ? formatMinor(balance.totalDue) : "",
    balance ? formatMinor(balance.previouslyPaid) : "",
    balance ? formatMinor(balance.remaining) : "",
    partial.enabled ? partial.firstReceiptNo : "",
    record.issuedAt,
  ];
}

/** History as CSV for a spreadsheet; the BOM lets Excel read ₱ and ñ correctly. */
export function toCsv(entries: readonly HistoryEntry[]): string {
  const rows = [CSV_HEADER, ...entries.map(csvRow)];
  return `﻿${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** Each receipt number may be used once on this device, voided ones included. */
export function clashIssue(records: readonly HistoryRecord[], draft: ReceiptDraft, link: HistoryLink | null): Issue | null {
  const number = draft.details.number.trim();
  if (number === "") return null;
  const clash = records.find((record) => sameNumber(record.number, number) && record.id !== link?.id);
  if (!clash) return null;
  const { dateText } = deriveReceipt(clash.draft);
  const message =
    clash.status === "void"
      ? `Receipt no. ${clash.number} belongs to a voided receipt (${dateText}). Voided numbers are never reused. Use the next free number.`
      : `Receipt no. ${clash.number} was already issued to ${clash.draft.details.payerName} on ${dateText}. Use the next free number.`;
  return { field: "number", message };
}

/** The same receipt again (e.g. monthly rent): new date, no number yet, not a partial payment. */
export function duplicateDraft(record: HistoryRecord, newId: () => string, today: string): ReceiptDraft {
  const draft = record.draft;
  return {
    ...draft,
    details: { ...draft.details, number: "", date: today, time: "" },
    items: draft.items.map((item) => ({ ...item, id: newId() })),
    partial: NO_PARTIAL_PAYMENT,
    layout: { ...draft.layout, watermark: draft.layout.watermark === "partial" ? "none" : draft.layout.watermark },
  };
}

/** The next instalment towards the same amount owed, or null when nothing is left to pay. */
export function nextPaymentDraft(record: HistoryRecord, newId: () => string, today: string): ReceiptDraft | null {
  const draft = record.draft;
  const { balance } = deriveReceipt(draft);
  if (!balance || balance.remaining <= 0n) return null;
  return {
    ...draft,
    details: { ...draft.details, number: "", date: today, time: "", notes: "", paymentDetails: EMPTY_PAYMENT_DETAILS },
    items: [{ id: newId(), description: draft.items[0]?.description ?? "", qty: "1", unitPrice: "" }],
    totals: { ...draft.totals, discountType: "fixed", discountValue: "0" },
    partial: {
      enabled: true,
      totalDue: draft.partial.totalDue,
      previouslyPaid: formatMinor(balance.previouslyPaid + balance.thisPayment),
      firstReceiptNo: draft.partial.firstReceiptNo.trim() || record.number,
    },
    layout: { ...draft.layout, watermark: "partial" },
  };
}
