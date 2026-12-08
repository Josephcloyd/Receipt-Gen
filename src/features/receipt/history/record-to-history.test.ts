// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useReceiptStore } from "../store/use-receipt-store";
import { isVoidMarkShown, recordToHistory } from "./record-to-history";
import { useHistoryStore } from "./use-history-store";

const receipt = () => useReceiptStore.getState();
const history = () => useHistoryStore.getState();

beforeEach(async () => {
  receipt().clearAll();
  await history().erase();
  receipt().updateDetails({ number: "DE001", payerName: "Ana" });
});

afterEach(async () => {
  await history().erase();
});

describe("recordToHistory", () => {
  it("does nothing while history is switched off", async () => {
    await recordToHistory(receipt().draft);
    expect(history().records).toEqual([]);
    expect(receipt().historyLink).toBeNull();
  });

  it("stores the finished receipt and links the editor to it", async () => {
    receipt().setKeepHistory(true);
    await recordToHistory(receipt().draft);
    expect(history().records.map((r) => r.number)).toEqual(["DE001"]);
    expect(receipt().historyLink).toMatchObject({ number: "DE001", isVoid: false });
  });

  it("stores the receipt that was sent, even if the editor changed meanwhile", async () => {
    receipt().setKeepHistory(true);
    const sent = receipt().draft;
    receipt().updateDetails({ payerName: "Someone else" });
    await recordToHistory(sent);
    expect(history().records[0].draft.details.payerName).toBe("Ana");
  });

  it("sending the same receipt twice keeps one record", async () => {
    receipt().setKeepHistory(true);
    await recordToHistory(receipt().draft);
    await recordToHistory(receipt().draft);
    expect(history().records).toHaveLength(1);
  });
});

describe("isVoidMarkShown", () => {
  it("shows VOID only on the voided receipt itself", () => {
    const state = receipt();
    expect(isVoidMarkShown({ ...state, historyLink: { id: "r1", number: "DE001", isVoid: true } })).toBe(true);
    expect(isVoidMarkShown({ ...state, historyLink: { id: "r1", number: "DE001", isVoid: false } })).toBe(false);
    expect(isVoidMarkShown({ ...state, historyLink: { id: "r1", number: "DE009", isVoid: true } })).toBe(false);
    expect(isVoidMarkShown({ ...state, historyLink: null })).toBe(false);
  });
});
