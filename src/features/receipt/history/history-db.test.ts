import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import { eraseRecords, loadRecords, restoreRecord, saveRecord } from "./history-db";
import type { HistoryRecord } from "./model";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;

function record(id: string, number: string, issuedAt: string): HistoryRecord {
  const draft = createDefaultDraft(ids);
  return {
    id,
    number,
    issuedAt,
    updatedAt: issuedAt,
    status: "issued",
    voidReason: "",
    voidedAt: "",
    draft: { ...draft, details: { ...draft.details, number, payerName: "Ana" } },
  };
}

afterEach(async () => {
  await eraseRecords();
});

describe("history storage on this device", () => {
  it("saves records and loads them newest first", async () => {
    await saveRecord(record("a", "DE001", "2026-12-01T00:00:00.000Z"));
    await saveRecord(record("b", "DE002", "2026-12-05T00:00:00.000Z"));
    const loaded = await loadRecords();
    expect(loaded.map((r) => r.id)).toEqual(["b", "a"]);
    expect(loaded[0].draft.details.payerName).toBe("Ana");
  });

  it("replaces a record saved again with the same id", async () => {
    await saveRecord(record("a", "DE001", "2026-12-01T00:00:00.000Z"));
    await saveRecord({ ...record("a", "DE001", "2026-12-01T00:00:00.000Z"), status: "void", voidReason: "Typo" });
    const loaded = await loadRecords();
    expect(loaded).toHaveLength(1);
    expect(loaded[0]).toMatchObject({ status: "void", voidReason: "Typo" });
  });

  it("erases everything", async () => {
    await saveRecord(record("a", "DE001", "2026-12-01T00:00:00.000Z"));
    await eraseRecords();
    expect(await loadRecords()).toEqual([]);
  });
});

describe("restoreRecord (stored data is not trusted)", () => {
  const fallback = createDefaultDraft(ids);

  it("keeps a valid record, signature included", () => {
    const valid = record("a", "DE001", "2026-12-01T00:00:00.000Z");
    const signature = { dataUrl: "data:image/png;base64,AAA", width: 10, height: 5 };
    const withSignature = { ...valid, draft: { ...valid.draft, receivedBy: { ...valid.draft.receivedBy, image: signature } } };
    expect(restoreRecord(withSignature, fallback)?.draft.receivedBy.image).toEqual(signature);
  });

  it.each([
    ["not an object", "junk"],
    ["no id", { ...record("a", "DE001", "2026-12-01T00:00:00.000Z"), id: "" }],
    ["bad number", { ...record("a", "DE001", "2026-12-01T00:00:00.000Z"), number: "<script>" }],
    ["bad status", { ...record("a", "DE001", "2026-12-01T00:00:00.000Z"), status: "deleted" }],
    ["bad date", { ...record("a", "DE001", "2026-12-01T00:00:00.000Z"), issuedAt: "yesterday" }],
  ])("drops a record with %s", (_label, raw) => {
    expect(restoreRecord(raw, fallback)).toBeNull();
  });

  it("repairs bad fields inside the receipt itself", () => {
    const valid = record("a", "DE001", "2026-12-01T00:00:00.000Z");
    const raw = { ...valid, draft: { ...valid.draft, layout: { ...valid.draft.layout, paperSize: "a0" } } };
    expect(restoreRecord(raw, fallback)?.draft.layout.paperSize).toBe("a4");
  });
});
