import { isValidReceiptNumber } from "@/lib/numbering/receipt-number";
import { createDefaultDraft } from "../model/defaults";
import type { ReceiptDraft } from "../model/types";
import { newId } from "../store/ids";
import { restoreDraft } from "../store/persistence";
import { MAX_VOID_REASON, type HistoryRecord } from "./model";

/**
 * Receipt history lives in this browser's IndexedDB (it can hold years of
 * receipts with logos and signatures, which localStorage cannot). Nothing is
 * sent anywhere.
 */
const DB_NAME = "urg-history";
const DB_VERSION = 1;
const STORE = "receipts";

let connection: Promise<IDBDatabase> | null = null;

export const isHistorySupported = (): boolean => typeof indexedDB !== "undefined";

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("History storage failed"));
  });
}

function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  const request = indexedDB.open(DB_NAME, DB_VERSION);
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "id" });
  };
  connection = settle(request).then((db) => {
    // Another tab upgrading or erasing the database: let it, and reconnect next time.
    db.onversionchange = () => {
      db.close();
      connection = null;
    };
    return db;
  });
  connection.catch(() => {
    connection = null;
  });
  return connection;
}

async function inStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  const transaction = db.transaction(STORE, mode);
  const committed = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("History storage failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("History storage was interrupted"));
  });
  const [result] = await Promise.all([settle(run(transaction.objectStore(STORE))), committed]);
  return result;
}

const isRecordLike = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown, max = 100): v is string => typeof v === "string" && v.length <= max;
const isTimestamp = (v: unknown): v is string => isText(v) && v !== "" && !Number.isNaN(Date.parse(v));

/** A stored record checked against today's shape; null if it can't be trusted. */
export function restoreRecord(raw: unknown, fallback: ReceiptDraft): HistoryRecord | null {
  if (!isRecordLike(raw)) return null;
  const { id, number, issuedAt, updatedAt, status, voidReason, voidedAt } = raw;
  const valid =
    isText(id) &&
    id !== "" &&
    isText(number) &&
    isValidReceiptNumber(number) &&
    isTimestamp(issuedAt) &&
    isTimestamp(updatedAt) &&
    (status === "issued" || status === "void") &&
    isText(voidReason, MAX_VOID_REASON) &&
    isText(voidedAt);
  if (!valid) return null;
  return { id, number, issuedAt, updatedAt, status, voidReason, voidedAt, draft: restoreDraft(fallback, raw.draft, true) };
}

/** Every stored record that passes the checks, newest first. */
export async function loadRecords(): Promise<readonly HistoryRecord[]> {
  const raw = await inStore("readonly", (store) => store.getAll());
  const fallback = createDefaultDraft(newId);
  return raw
    .map((item) => restoreRecord(item, fallback))
    .filter((record): record is HistoryRecord => record !== null)
    .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export async function saveRecord(record: HistoryRecord): Promise<void> {
  await inStore("readwrite", (store) => store.put(record));
}

/** Writes several records in one transaction: all of them are stored, or none. */
export async function saveRecords(records: readonly HistoryRecord[]): Promise<void> {
  const [first, ...rest] = records;
  if (!first) return;
  await inStore("readwrite", (store) => {
    for (const record of rest) store.put(record);
    return store.put(first);
  });
}

/** Removes every record (used by "turn off history" and "clear my data"). */
export async function eraseRecords(): Promise<void> {
  await inStore("readwrite", (store) => store.clear());
}
