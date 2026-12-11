import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDefaultDraft } from "../model/defaults";
import type { ReceiptDraft } from "../model/types";
import { loadRecords } from "./history-db";
import { useHistoryStore } from "./use-history-store";

let n = 0;
const ids = (): string => `id-${(n += 1)}`;
const history = () => useHistoryStore.getState();

function receipt(number: string): ReceiptDraft {
  const base = createDefaultDraft(ids);
  return { ...base, details: { ...base.details, number, payerName: "Ana" } };
}

beforeEach(async () => {
  await history().erase();
});

afterEach(async () => {
  await history().erase();
});

describe("history store", () => {
  it("loads what is stored on this device", async () => {
    await history().load();
    expect(history().status).toBe("ready");
    expect(history().records).toEqual([]);
  });

  it("records an issued receipt and returns its link", async () => {
    await history().load();
    const link = await history().record(receipt("DE001"), null);
    expect(link).toMatchObject({ number: "DE001", isVoid: false });
    expect(history().records.map((r) => r.number)).toEqual(["DE001"]);
    expect((await loadRecords()).map((r) => r.number)).toEqual(["DE001"]);
  });

  it("sending the opened receipt again updates it instead of adding another", async () => {
    await history().load();
    const link = await history().record(receipt("DE001"), null);
    await history().record(receipt("DE001"), link);
    expect(history().records).toHaveLength(1);
  });

  it("two quick sends of a new receipt keep one record", async () => {
    await history().load();
    const [a, b] = await Promise.all([history().record(receipt("DE001"), null), history().record(receipt("DE001"), null)]);
    expect(a?.id).toBe(b?.id);
    expect(history().records).toHaveLength(1);
    expect(await loadRecords()).toHaveLength(1);
  });

  it("an erase is not undone by a save that was already under way", async () => {
    await history().load();
    const saving = history().record(receipt("DE001"), null);
    const erasing = history().erase();
    await Promise.all([saving, erasing]);
    expect(history().records).toEqual([]);
    expect(await loadRecords()).toEqual([]);
  });

  it("voids a receipt, keeping its number, on the device too", async () => {
    await history().load();
    const link = await history().record(receipt("DE001"), null);
    await history().voidReceipt(link?.id ?? "", "Wrong payer");
    expect(history().records[0]).toMatchObject({ number: "DE001", status: "void", voidReason: "Wrong payer" });
    expect((await loadRecords())[0].status).toBe("void");
  });

  it("refuses to void without a reason", async () => {
    await history().load();
    const link = await history().record(receipt("DE001"), null);
    await history().voidReceipt(link?.id ?? "", "   ");
    expect(history().records[0].status).toBe("issued");
  });

  it("restores receipts from a backup into memory and the device, without doubling any", async () => {
    await history().load();
    await history().record(receipt("001"), null);
    const backedUp = history().records;
    await history().erase();
    await history().record(receipt("002"), null);

    const result = await history().restore([...backedUp, ...history().records]);
    expect(result).toMatchObject({ added: 1, updated: 0, skipped: 1 });
    expect(history().records.map((r) => r.number).sort()).toEqual(["001", "002"]);
    expect((await loadRecords()).map((r) => r.number).sort()).toEqual(["001", "002"]);
  });

  it("restoring nothing new changes nothing", async () => {
    await history().load();
    await history().record(receipt("001"), null);
    expect(await history().restore(history().records)).toMatchObject({ added: 0, skipped: 1 });
    expect(history().records).toHaveLength(1);
  });

  it("erases the history from memory and the device", async () => {
    await history().load();
    await history().record(receipt("DE001"), null);
    await history().erase();
    expect(history().records).toEqual([]);
    expect(await loadRecords()).toEqual([]);
  });
});
