// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveInArray, useReceiptStore } from "./use-receipt-store";

const store = () => useReceiptStore.getState();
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

  it("assigns month-coded guest numbers that increment", () => {
    store().updateDetails({ date: "2026-03-05" });
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("MR001");
    store().assignNextNumber();
    expect(store().draft.details.number).toBe("MR002");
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
    expect(d.details.number).toMatch(/^[A-Z]{2}\d{3}$/);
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
