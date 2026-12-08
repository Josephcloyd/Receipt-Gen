import { describe, expect, it } from "vitest";
import {
  addSavedItemToReceipt,
  isItemSaved,
  matchPayers,
  matchSavedItems,
  MAX_RECENT_PAYERS,
  MAX_SAVED_ITEMS,
  upsertRecentPayer,
  upsertSavedItem,
  type SavedItem,
  type SavedPayer,
} from "./device-lists";

const item = (id: string, description: string, unitPrice = "10"): SavedItem => ({ id, description, unitPrice });
const payer = (name: string, address = "", tin = ""): SavedPayer => ({ name, address, tin });

describe("upsertSavedItem", () => {
  it("adds new items to the front", () => {
    const list = upsertSavedItem([item("a", "Ink")], { description: "Paper", unitPrice: "5" }, "b");
    expect(list.map((i) => i.description)).toEqual(["Paper", "Ink"]);
  });

  it("updates the price of an item with the same description (any case/spacing)", () => {
    const list = upsertSavedItem([item("a", "Ink refill", "10")], { description: "  ink  REFILL ", unitPrice: "12" }, "b");
    expect(list).toEqual([{ id: "a", description: "ink REFILL", unitPrice: "12" }]);
  });

  it("ignores blank descriptions", () => {
    const list = [item("a", "Ink")];
    expect(upsertSavedItem(list, { description: "   ", unitPrice: "1" }, "b")).toBe(list);
  });

  it("keeps at most MAX_SAVED_ITEMS", () => {
    const full = Array.from({ length: MAX_SAVED_ITEMS }, (_, i) => item(`i${i}`, `Item ${i}`));
    const list = upsertSavedItem(full, { description: "New", unitPrice: "1" }, "new");
    expect(list).toHaveLength(MAX_SAVED_ITEMS);
    expect(list[0].description).toBe("New");
  });

  it("does not mutate the input", () => {
    const list = [item("a", "Ink")];
    upsertSavedItem(list, { description: "Paper", unitPrice: "5" }, "b");
    expect(list).toEqual([item("a", "Ink")]);
  });
});

describe("isItemSaved", () => {
  it("matches description loosely and price exactly", () => {
    const list = [item("a", "Ink refill", "10")];
    expect(isItemSaved(list, { description: " ink  refill", unitPrice: "10 " })).toBe(true);
    expect(isItemSaved(list, { description: "Ink refill", unitPrice: "12" })).toBe(false);
  });
});

describe("upsertRecentPayer", () => {
  it("moves a returning payer to the front with their latest details", () => {
    const list = upsertRecentPayer([payer("Ana"), payer("Juan", "Old St.")], payer("juan", "New St.", "123"));
    expect(list).toEqual([payer("juan", "New St.", "123"), payer("Ana")]);
  });

  it("ignores payers without a name and caps the list", () => {
    expect(upsertRecentPayer([payer("Ana")], payer("  "))).toEqual([payer("Ana")]);
    const full = Array.from({ length: MAX_RECENT_PAYERS }, (_, i) => payer(`P${i}`));
    expect(upsertRecentPayer(full, payer("New"))).toHaveLength(MAX_RECENT_PAYERS);
  });
});

describe("matching", () => {
  const payers = [payer("Juan Dela Cruz"), payer("Ana Santos"), payer("Juanita Reyes")];

  it("finds payers by any part of the name, skipping an exact match already typed", () => {
    expect(matchPayers(payers, "juan").map((p) => p.name)).toEqual(["Juan Dela Cruz", "Juanita Reyes"]);
    expect(matchPayers(payers, "Ana Santos")).toEqual([]);
    expect(matchPayers(payers, "")).toHaveLength(3);
    expect(matchPayers(payers, "", 2)).toHaveLength(2);
  });

  it("finds saved items by description", () => {
    const items = [item("a", "Tarpaulin 3x6"), item("b", "Sticker"), item("c", "tarpaulin 2x4")];
    expect(matchSavedItems(items, "TARP").map((i) => i.id)).toEqual(["a", "c"]);
    expect(matchSavedItems(items, "")).toHaveLength(3);
  });
});

describe("addSavedItemToReceipt", () => {
  const saved = item("s", "Sticker", "15");

  it("fills the starting blank row instead of adding a second one", () => {
    const items = addSavedItemToReceipt([{ id: "row", description: "", qty: "1", unitPrice: "" }], saved, "new");
    expect(items).toEqual([{ id: "row", description: "Sticker", qty: "1", unitPrice: "15" }]);
  });

  it("appends after rows that already have content", () => {
    const items = addSavedItemToReceipt([{ id: "row", description: "Ink", qty: "2", unitPrice: "5" }], saved, "new");
    expect(items).toHaveLength(2);
    expect(items[1]).toEqual({ id: "new", description: "Sticker", qty: "1", unitPrice: "15" });
  });
});
