import { describe, expect, it } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import { backupFileName, backupReminder, createBackup, mergeRecords, readBackup, type BackupResult } from "./backup";
import type { HistoryRecord } from "./model";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;
const NOW = new Date("2026-12-11T09:00:00Z");
/** Fewer key-stretching rounds than real backups, so the tests stay quick. */
const FAST = { iterations: 1_000 };

function record(id: string, number: string, payerName = "Ana", updatedAt = "2026-12-01T00:00:00.000Z"): HistoryRecord {
  const draft = createDefaultDraft(ids);
  return {
    id,
    number,
    issuedAt: "2026-12-01T00:00:00.000Z",
    updatedAt,
    status: "issued",
    voidReason: "",
    voidedAt: "",
    draft: { ...draft, details: { ...draft.details, number, payerName } },
  };
}

const ok = (result: BackupResult): readonly HistoryRecord[] => {
  if (!result.ok) throw new Error(`expected a readable backup, got ${result.problem}`);
  return result.records;
};

describe("createBackup / readBackup", () => {
  it("round-trips every receipt without a password", async () => {
    const records = [record("a", "001"), record("b", "002", "Ben")];
    const text = await createBackup(records, { now: NOW });
    expect(JSON.parse(text)).toMatchObject({ app: "receipt-generator-backup", version: 1, locked: false, count: 2 });

    const restored = ok(await readBackup(text));
    expect(restored.map((r) => [r.id, r.number, r.draft.details.payerName])).toEqual([
      ["a", "001", "Ana"],
      ["b", "002", "Ben"],
    ]);
  });

  it("locks the file with a password so the receipts cannot be read without it", async () => {
    const text = await createBackup([record("a", "001", "Secret Customer")], { now: NOW, password: "mango 22", ...FAST });
    expect(text).not.toContain("Secret Customer");
    expect(JSON.parse(text)).toMatchObject({ locked: true, count: 1 });

    expect(await readBackup(text)).toEqual({ ok: false, problem: "needs-password" });
    expect(await readBackup(text, "wrong")).toEqual({ ok: false, problem: "wrong-password" });
    expect(ok(await readBackup(text, "mango 22"))[0].draft.details.payerName).toBe("Secret Customer");
  });

  it("treats an empty password as no password", async () => {
    const text = await createBackup([record("a", "001")], { now: NOW, password: "", ...FAST });
    expect(JSON.parse(text).locked).toBe(false);
  });

  it.each([
    ["not JSON", "hello"],
    ["another app's file", JSON.stringify({ app: "something-else", version: 1 })],
    ["an array", "[]"],
  ])("rejects %s", async (_name, text) => {
    expect(await readBackup(text)).toEqual({ ok: false, problem: "not-a-backup" });
  });

  it("rejects a backup from a newer version of the app", async () => {
    const text = JSON.stringify({ app: "receipt-generator-backup", version: 99, locked: false, records: [] });
    expect(await readBackup(text)).toEqual({ ok: false, problem: "newer-version" });
  });

  it("rejects a damaged file instead of loading part of it", async () => {
    const good = JSON.parse(await createBackup([record("a", "001")], { now: NOW }));
    expect(await readBackup(JSON.stringify({ ...good, records: "oops" }))).toEqual({ ok: false, problem: "damaged" });

    const locked = JSON.parse(await createBackup([record("a", "001")], { now: NOW, password: "pw", ...FAST }));
    const tampered = { ...locked, data: `${locked.data.slice(0, -4)}AAAA` };
    expect(await readBackup(JSON.stringify(tampered), "pw")).toEqual({ ok: false, problem: "wrong-password" });
    expect(await readBackup(JSON.stringify({ ...locked, iterations: 1e12 }), "pw")).toEqual({ ok: false, problem: "damaged" });
  });

  it("drops receipts that fail the checks and keeps the rest", async () => {
    const good = JSON.parse(await createBackup([record("a", "001")], { now: NOW }));
    const evil = { ...record("b", "002"), number: "<script>" };
    const restored = ok(await readBackup(JSON.stringify({ ...good, records: [...good.records, evil, 42] })));
    expect(restored.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("mergeRecords", () => {
  it("adds new receipts and never doubles one already on the device", () => {
    const existing = [record("a", "001")];
    const merged = mergeRecords(existing, [record("a", "001"), record("b", "002")]);
    expect(merged.toSave.map((r) => r.id)).toEqual(["b"]);
    expect(merged).toMatchObject({ added: 1, updated: 0, skipped: 1 });
  });

  it("takes the newer copy of the same receipt, so a void in the backup is kept", () => {
    const existing = [record("a", "001")];
    const voided: HistoryRecord = { ...record("a", "001", "Ana", "2026-12-05T00:00:00.000Z"), status: "void", voidReason: "Typo" };
    const merged = mergeRecords(existing, [voided]);
    expect(merged.toSave).toEqual([voided]);
    expect(merged).toMatchObject({ added: 0, updated: 1, skipped: 0 });
  });

  it("keeps the device's receipt when the backup has a different one with the same number", () => {
    const merged = mergeRecords([record("a", "001", "Ana")], [record("z", "001", "Someone else")]);
    expect(merged.toSave).toEqual([]);
    expect(merged).toMatchObject({ added: 0, updated: 0, skipped: 1 });
  });

  it("reads each number only once within the backup itself", () => {
    const merged = mergeRecords([], [record("a", "001"), record("b", "001")]);
    expect(merged.toSave.map((r) => r.id)).toEqual(["a"]);
  });
});

describe("backupReminder", () => {
  const day = (iso: string): Date => new Date(iso);

  it("says nothing while there is nothing to back up", () => {
    expect(backupReminder(null, 0, NOW)).toBeNull();
  });

  it("nudges when receipts were never backed up", () => {
    expect(backupReminder(null, 3, NOW)).toEqual({ text: "Not backed up yet.", isOverdue: true });
  });

  it.each([
    ["2026-12-11T01:00:00Z", "Last backup: today.", false],
    ["2026-12-10T01:00:00Z", "Last backup: yesterday.", false],
    ["2026-12-06T01:00:00Z", "Last backup: 5 days ago.", false],
    ["2026-11-29T01:00:00Z", "Last backup: 12 days ago.", true],
  ])("after a backup on %s says %j", (when, text, isOverdue) => {
    expect(backupReminder(when, 3, day("2026-12-11T12:00:00Z"))).toEqual({ text, isOverdue });
  });

  it("treats an unreadable date as never backed up", () => {
    expect(backupReminder("someday", 3, NOW)?.text).toBe("Not backed up yet.");
  });
});

it("names the file after the day it was made", () => {
  expect(backupFileName(new Date(2026, 11, 11))).toBe("Receipts backup 2026-12-11.json");
});
