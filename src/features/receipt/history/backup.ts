import { createDefaultDraft } from "../model/defaults";
import { newId } from "../store/ids";
import { restoreRecord } from "./history-db";
import type { HistoryRecord } from "./model";

/**
 * A backup is one JSON file holding every receipt in the history. The owner
 * keeps it wherever they like (Drive, email, chat); it never passes through
 * our servers. With a password the receipts are locked with AES-GCM, using a
 * key stretched from the password (PBKDF2-SHA-256), so the file is unreadable
 * without it. Reading a backup trusts nothing: every receipt in it is checked
 * the same way stored history is.
 */
const APP = "receipt-generator-backup";
const VERSION = 1;
/** Key-stretching rounds for new backups (current OWASP advice for PBKDF2-SHA-256). */
const DEFAULT_ITERATIONS = 600_000;
/** Bounds for rounds read from a file: a huge number would freeze the phone. */
const MIN_ITERATIONS = 1_000;
const MAX_ITERATIONS = 5_000_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
/** Larger files are refused before reading (years of receipts with logos fit well under this). */
export const MAX_BACKUP_BYTES = 200 * 1024 * 1024;
/** After this many days without a backup the reminder turns into a warning. */
const OVERDUE_DAYS = 7;
const DAY_MS = 86_400_000;

export type BackupProblem = "not-a-backup" | "newer-version" | "needs-password" | "wrong-password" | "damaged";

export type BackupResult =
  | { readonly ok: true; readonly records: readonly HistoryRecord[] }
  | { readonly ok: false; readonly problem: BackupProblem };

interface BackupOptions {
  readonly now: Date;
  /** Optional; an empty password means the file is not locked. */
  readonly password?: string;
  readonly iterations?: number;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (problem: BackupProblem): BackupResult => ({ ok: false, problem });

/* ---- base64 for binary data (chunked: receipts with logos are large) ---- */

const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

function fromBase64(text: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof text !== "string") return null;
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/* ---- locking ---- */

async function keyFrom(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function lock(json: string, password: string, iterations: number): Promise<Record<string, unknown>> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await keyFrom(password, salt, iterations);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(json));
  return { kdf: "PBKDF2-SHA-256", iterations, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) };
}

/** The locked receipts as JSON text, or the problem that stopped them being read. */
async function unlock(file: Record<string, unknown>, password: string): Promise<string | BackupProblem> {
  const { iterations } = file;
  const salt = fromBase64(file.salt);
  const iv = fromBase64(file.iv);
  const data = fromBase64(file.data);
  const isRounds = typeof iterations === "number" && Number.isInteger(iterations);
  if (!isRounds || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS || !salt || !iv || !data) return "damaged";
  try {
    const key = await keyFrom(password, salt, iterations);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data));
  } catch {
    // AES-GCM cannot tell a wrong password from an altered file; the password is far more likely.
    return "wrong-password";
  }
}

/* ---- reading and writing ---- */

export async function createBackup(records: readonly HistoryRecord[], options: BackupOptions): Promise<string> {
  const head = { app: APP, version: VERSION, createdAt: options.now.toISOString(), count: records.length };
  const password = options.password ?? "";
  if (password === "") return JSON.stringify({ ...head, locked: false, records });
  const locked = await lock(JSON.stringify(records), password, options.iterations ?? DEFAULT_ITERATIONS);
  return JSON.stringify({ ...head, locked: true, ...locked });
}

function checkedRecords(raw: unknown): BackupResult {
  if (!Array.isArray(raw)) return fail("damaged");
  const fallback = createDefaultDraft(newId);
  const records = raw.map((item) => restoreRecord(item, fallback)).filter((r): r is HistoryRecord => r !== null);
  return { ok: true, records };
}

export async function readBackup(text: string, password = ""): Promise<BackupResult> {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return fail("not-a-backup");
  }
  if (!isObject(file) || file.app !== APP || typeof file.version !== "number") return fail("not-a-backup");
  if (file.version > VERSION) return fail("newer-version");
  if (file.locked !== true) return checkedRecords(file.records);

  if (password === "") return fail("needs-password");
  const unlocked = await unlock(file, password);
  if (unlocked === "damaged" || unlocked === "wrong-password") return fail(unlocked);
  try {
    return checkedRecords(JSON.parse(unlocked));
  } catch {
    return fail("damaged");
  }
}

/* ---- merging into the history on this device ---- */

export interface MergeResult {
  /** Records to write: new ones, and newer copies of ones already here. */
  readonly toSave: readonly HistoryRecord[];
  readonly added: number;
  readonly updated: number;
  /** Already here, or a different receipt already uses the number. */
  readonly skipped: number;
}

/** Restoring never deletes or doubles anything; a receipt number stays with the receipt already here. */
export function mergeRecords(existing: readonly HistoryRecord[], incoming: readonly HistoryRecord[]): MergeResult {
  const byId = new Map(existing.map((record) => [record.id, record]));
  const numbers = new Set(existing.map((record) => record.number.toUpperCase()));
  const toSave: HistoryRecord[] = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const record of incoming) {
    const mine = byId.get(record.id);
    if (mine) {
      if (Date.parse(record.updatedAt) > Date.parse(mine.updatedAt)) {
        toSave.push(record);
        byId.set(record.id, record);
        updated += 1;
      } else {
        skipped += 1;
      }
    } else if (numbers.has(record.number.toUpperCase())) {
      skipped += 1;
    } else {
      toSave.push(record);
      byId.set(record.id, record);
      numbers.add(record.number.toUpperCase());
      added += 1;
    }
  }
  return { toSave, added, updated, skipped };
}

/* ---- reminder ---- */

export interface BackupReminder {
  readonly text: string;
  readonly isOverdue: boolean;
}

const startOfDay = (date: Date): number => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export function backupReminder(lastBackupAt: string | null, recordCount: number, now: Date): BackupReminder | null {
  if (recordCount === 0) return null;
  const last = lastBackupAt === null ? Number.NaN : Date.parse(lastBackupAt);
  if (Number.isNaN(last)) return { text: "Not backed up yet.", isOverdue: true };
  const days = Math.max(0, Math.round((startOfDay(now) - startOfDay(new Date(last))) / DAY_MS));
  const when = days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return { text: `Last backup: ${when}.`, isOverdue: days >= OVERDUE_DAYS };
}

export function backupFileName(now: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `Receipts backup ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}
