import type { LineItem } from "./types";

/** A product or service the user sells often, kept on their device. */
export interface SavedItem {
  readonly id: string;
  readonly description: string;
  readonly unitPrice: string;
}

/** Someone the user has issued a receipt to before, kept on their device. */
export interface SavedPayer {
  readonly name: string;
  readonly address: string;
  readonly tin: string;
}

export const MAX_SAVED_ITEMS = 200;
export const MAX_RECENT_PAYERS = 30;
const DEFAULT_MATCH_LIMIT = 6;

const tidy = (text: string): string => text.trim().replace(/\s+/g, " ");
const key = (text: string): string => tidy(text).toLowerCase();

/** Adds an item to the front of the list, or updates the price of the same description. */
export function upsertSavedItem(
  list: readonly SavedItem[],
  entry: { description: string; unitPrice: string },
  id: string,
): readonly SavedItem[] {
  const description = tidy(entry.description);
  if (description === "") return list;
  const existing = list.find((saved) => key(saved.description) === key(description));
  if (existing) {
    return list.map((saved) => (saved === existing ? { ...saved, description, unitPrice: entry.unitPrice.trim() } : saved));
  }
  return [{ id, description, unitPrice: entry.unitPrice.trim() }, ...list].slice(0, MAX_SAVED_ITEMS);
}

/** True when this description and price are already in the list. */
export function isItemSaved(list: readonly SavedItem[], entry: { description: string; unitPrice: string }): boolean {
  return list.some((saved) => key(saved.description) === key(entry.description) && saved.unitPrice === entry.unitPrice.trim());
}

/** Puts the payer first (most recent), replacing an older entry with the same name. */
export function upsertRecentPayer(list: readonly SavedPayer[], entry: SavedPayer): readonly SavedPayer[] {
  const name = tidy(entry.name);
  if (name === "") return list;
  const others = list.filter((saved) => key(saved.name) !== key(name));
  return [{ name, address: entry.address.trim(), tin: entry.tin.trim() }, ...others].slice(0, MAX_RECENT_PAYERS);
}

/** Suggestions for what has been typed; an exact match needs no suggestion. */
export function matchPayers(list: readonly SavedPayer[], query: string, limit = DEFAULT_MATCH_LIMIT): readonly SavedPayer[] {
  const q = key(query);
  return list.filter((saved) => key(saved.name).includes(q) && key(saved.name) !== q).slice(0, limit);
}

export function matchSavedItems(list: readonly SavedItem[], query: string): readonly SavedItem[] {
  const q = key(query);
  return list.filter((saved) => key(saved.description).includes(q));
}

const isBlankRow = (item: LineItem): boolean => item.description.trim() === "" && item.unitPrice.trim() === "";

/** Adds a saved item as a line (qty 1); fills the starting blank row rather than leaving it empty. */
export function addSavedItemToReceipt(items: readonly LineItem[], saved: SavedItem, newId: string): readonly LineItem[] {
  const line = { description: saved.description, qty: "1", unitPrice: saved.unitPrice };
  if (items.length === 1 && isBlankRow(items[0])) return [{ ...items[0], ...line }];
  return [...items, { id: newId, ...line }];
}
