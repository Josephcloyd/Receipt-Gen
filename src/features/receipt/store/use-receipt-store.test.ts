// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistoryStore } from "../history/use-history-store";
import { moveInArray, useReceiptStore } from "./use-receipt-store";

const store = () => useReceiptStore.getState();
const saved = (): string => window.localStorage.getItem("urg-guest-receipt") ?? "";
const SIGNATURE = { dataUrl: "data:image/png;base64,AAA", width: 10, height: 5 };

/** Storage writes are debounced; jump past the delay before reading localStorage. */
const SAVE_DELAY_MS = 1_000;

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  store().clearAll();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("moveInArray", () => {
  it("swaps with the neighbour and ignores moves past the ends", () => {
    expect(moveInArray(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveInArray(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveInArray(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });

  it("does not mutate the input", () => {
    const input = Object.freeze(["a", "b"]);
    expect(moveInArray(input, 0, 1)).toEqual(["b", "a"]);
  });
});

describe("receipt store", () => {
  it("clears verification whenever the receipt changes", () => {
    store().setVerified(true);
    expect(store().verified).toBe(true);
    store().updateDetails({ payerName: "Ana" });
    expect(store().verified).toBe(false);
  });

  it("adds, edits, reorders and removes items immutably", () => {
    const before = store().draft;
    store().addItem();
    const [first, second] = store().draft.items;
    store().updateItem(second.id, { description: "Second" });
    store().moveItem(second.id, -1);
    expect(store().draft.items.map((i) => i.description)).toEqual(["Second", ""]);
    store().removeItem(first.id);
    expect(store().draft.items).toHaveLength(1);
    expect(before.items).toHaveLength(1); // original draft untouched
  });

  it("assigns running numbers: only digits when there is no prefix", () => {
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("001");
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("002");
  });

  it("puts only the owner's prefix in front of the count", () => {
    store().updateBranding({ numberPrefix: "JA" });
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("JA001");
  });

  it("starting the next receipt continues after a number typed by hand", () => {
    store().assignNextNumber();
    store().updateDetails({ number: "105" });
    store().startNewReceipt();
    expect(store().draft.details.number).toBe("106");
    store().startNewReceipt();
    expect(store().draft.details.number).toBe("107");
  });

  it("starts a new receipt keeping branding but clearing payer, items and signatures", () => {
    store().updateBranding({ businessName: "Cloy's Bakery" });
    store().updateDetails({ payerName: "Ana" });
    store().updateSignatory("receivedBy", { name: "Cloy", image: SIGNATURE });
    store().startNewReceipt();
    const d = store().draft;
    expect(d.branding.businessName).toBe("Cloy's Bakery");
    expect(d.details.payerName).toBe("");
    expect(d.receivedBy).toMatchObject({ name: "Cloy", image: null });
    expect(d.details.number).toMatch(/^\d{3}$/);
  });

  it("leaves signatures off until turned on, and keeps the choice for the next receipt", () => {
    expect(store().draft.layout.showSignatures).toBe(false);
    store().updateLayout({ showSignatures: true });
    store().startNewReceipt();
    expect(store().draft.layout.showSignatures).toBe(true);
    store().clearAll();
    expect(store().draft.layout.showSignatures).toBe(false);
  });

  it("on a fresh device, takes the business details from a restored backup", () => {
    const restored = { ...store().draft.branding, businessName: "Dalisay Printing", numberPrefix: "DP-" };
    store().adoptBranding(restored);
    expect(store().draft.branding).toMatchObject({ businessName: "Dalisay Printing", numberPrefix: "DP-" });

    store().adoptBranding({ ...restored, businessName: "Someone Else" });
    expect(store().draft.branding.businessName).toBe("Dalisay Printing"); // never overwrites a set-up business
  });

  it("remembers the last backup until history is turned off or everything is cleared", () => {
    store().setLastBackupAt("2026-12-11T09:00:00.000Z");
    expect(store().lastBackupAt).toBe("2026-12-11T09:00:00.000Z");
    store().setKeepHistory(false);
    expect(store().lastBackupAt).toBeNull();
    store().setLastBackupAt("2026-12-11T09:00:00.000Z");
    store().clearAll();
    expect(store().lastBackupAt).toBeNull();
  });

  it("never writes signatures to localStorage", () => {
    store().updateSignatory("receivedBy", { image: SIGNATURE });
    store().setApprovedByEnabled(true);
    store().updateSignatory("approvedBy", { image: SIGNATURE });
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    const saved = window.localStorage.getItem("urg-guest-receipt") ?? "";
    expect(saved).toContain("receivedBy");
    expect(saved).not.toContain(SIGNATURE.dataUrl);
    expect(store().draft.receivedBy.image).toEqual(SIGNATURE); // still in memory for the receipt
  });

  it("restores a saved draft and drops invalid saved values", async () => {
    window.localStorage.setItem(
      "urg-guest-receipt",
      JSON.stringify({ state: { draft: { branding: { businessName: "Saved Shop" }, layout: { paperSize: "a0" } } }, version: 1 }),
    );
    await useReceiptStore.persist.rehydrate();
    expect(store().draft.branding.businessName).toBe("Saved Shop");
    expect(store().draft.layout.paperSize).toBe("a4");
  });

  it("finishes loading even when the saved data is unreadable", async () => {
    window.localStorage.setItem("urg-guest-receipt", "{broken");
    await useReceiptStore.persist.rehydrate();
    expect(useReceiptStore.persist.hasHydrated()).toBe(true);
  });

  it("forgets everything on clearAll", () => {
    store().updateBranding({ businessName: "X" });
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    store().clearAll();
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(store().draft.branding.businessName).toBe("");
    expect(store().guestCounter).toBeNull();
    expect(window.localStorage.getItem("urg-guest-receipt")).toBeNull();
  });
});

describe("device lists and opt-ins", () => {

  it("saves a line to the price list and adds it back into a new receipt", () => {
    const row = store().draft.items[0];
    store().updateItem(row.id, { description: "Sticker", unitPrice: "15" });
    store().saveItemToList(row.id);
    expect(store().savedItems.map((i) => i.description)).toEqual(["Sticker"]);

    store().startNewReceipt();
    store().addSavedItem(store().savedItems[0].id);
    expect(store().draft.items).toHaveLength(1); // filled the blank row
    expect(store().draft.items[0]).toMatchObject({ description: "Sticker", qty: "1", unitPrice: "15" });
    expect(store().verified).toBe(false);

    store().removeSavedItem(store().savedItems[0].id);
    expect(store().savedItems).toEqual([]);
  });

  it("remembers the payer when a receipt is finished, and can apply or forget them", () => {
    store().updateDetails({ payerName: "Juan Dela Cruz", payerAddress: "Cebu City", payerTin: "123" });
    store().startNewReceipt();
    expect(store().recentPayers).toEqual([{ name: "Juan Dela Cruz", address: "Cebu City", tin: "123" }]);
    expect(store().draft.details.payerName).toBe("");

    store().applyPayer(store().recentPayers[0]);
    expect(store().draft.details).toMatchObject({ payerName: "Juan Dela Cruz", payerAddress: "Cebu City", payerTin: "123" });

    store().forgetPayer("juan dela cruz");
    expect(store().recentPayers).toEqual([]);
  });

  it("stops remembering payers, and erases the list, when switched off", () => {
    store().updateDetails({ payerName: "Ana" });
    store().recordPayer();
    store().setRememberPayers(false);
    expect(store().recentPayers).toEqual([]);
    store().recordPayer();
    expect(store().recentPayers).toEqual([]);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(JSON.parse(saved()).state.recentPayers).toEqual([]);
  });

  it("keeps the signature on this device only after opting in", () => {
    store().updateSignatory("receivedBy", { image: SIGNATURE });
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(saved()).not.toContain(SIGNATURE.dataUrl);

    store().setRememberSignature(true);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(saved()).toContain(SIGNATURE.dataUrl);

    store().startNewReceipt();
    expect(store().draft.receivedBy.image).toEqual(SIGNATURE); // still signed on the next receipt

    store().setRememberSignature(false);
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(saved()).not.toContain(SIGNATURE.dataUrl);
  });

  it("clearAll also forgets the lists and opt-ins", () => {
    store().updateItem(store().draft.items[0].id, { description: "Ink" });
    store().saveItemToList(store().draft.items[0].id);
    store().setRememberSignature(true);
    store().clearAll();
    expect(store().savedItems).toEqual([]);
    expect(store().rememberSignature).toBe(false);
    expect(store().rememberPayers).toBe(true);
  });
});

describe("partial payments", () => {
  it("switching on uses the PARTIAL stamp in place of PAID or none", () => {
    store().updateLayout({ watermark: "paid" });
    store().setPartialEnabled(true);
    expect(store().draft.partial.enabled).toBe(true);
    expect(store().draft.layout.watermark).toBe("partial");
    store().updatePartial({ totalDue: "20000" });
    expect(store().draft.partial.totalDue).toBe("20000");
  });

  it("switching off removes the PARTIAL stamp but keeps other stamps", () => {
    store().setPartialEnabled(true);
    store().setPartialEnabled(false);
    expect(store().draft.layout.watermark).toBe("none");
    store().updateLayout({ watermark: "copy" });
    store().setPartialEnabled(true);
    expect(store().draft.layout.watermark).toBe("copy");
  });

  it("a new receipt is not a partial payment", () => {
    store().setPartialEnabled(true);
    store().startNewReceipt();
    expect(store().draft.partial.enabled).toBe(false);
    expect(store().draft.layout.watermark).toBe("none");
  });
});

describe("receipt history link", () => {
  const issuedRecord = (number: string) => {
    const draft = { ...store().draft, details: { ...store().draft.details, number } };
    return { id: `rec-${number}`, number, issuedAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z", status: "issued" as const, voidReason: "", voidedAt: "", draft };
  };

  afterEach(() => {
    useHistoryStore.setState({ records: [] });
  });

  it("'Use next number' skips numbers already in the history", () => {
    useHistoryStore.setState({ records: [issuedRecord("001"), issuedRecord("002")] });
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("003");
  });

  it("opening a receipt from history shows it as checked and linked", () => {
    const record = issuedRecord("001");
    store().openFromHistory(record.draft, { id: record.id, number: "001", isVoid: false });
    expect(store().verified).toBe(true);
    expect(store().historyLink).toEqual({ id: record.id, number: "001", isVoid: false });
    expect(store().draft.details.number).toBe("001");
  });

  it("starting from a history receipt gives it the next free number, unchecked and unlinked", () => {
    useHistoryStore.setState({ records: [issuedRecord("001")] });
    store().setHistoryLink({ id: "rec-001", number: "001", isVoid: false });
    const base = store().draft;
    store().startFrom({ ...base, details: { ...base.details, number: "", date: "2026-03-09" }, receivedBy: { ...base.receivedBy, image: SIGNATURE } });
    expect(store().draft.details.number).toBe("002");
    expect(store().verified).toBe(false);
    expect(store().historyLink).toBeNull();
    expect(store().draft.receivedBy.image).toBeNull();
  });

  it("remembers the history opt-in and link between visits", () => {
    store().setKeepHistory(true);
    store().setHistoryLink({ id: "rec-1", number: "001", isVoid: false });
    vi.advanceTimersByTime(SAVE_DELAY_MS);
    expect(saved()).toContain('"keepHistory":true');
    expect(saved()).toContain('"historyLink":{"id":"rec-1"');
  });

  it("a new receipt is no longer linked to the history record", () => {
    store().setHistoryLink({ id: "rec-1", number: "001", isVoid: false });
    store().startNewReceipt();
    expect(store().historyLink).toBeNull();
  });

  it("clearAll switches history off", () => {
    store().setKeepHistory(true);
    store().clearAll();
    expect(store().keepHistory).toBe(false);
    expect(store().historyLink).toBeNull();
  });
});
