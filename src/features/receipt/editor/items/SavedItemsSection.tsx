"use client";

import { useState } from "react";
import { TextField } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { formatMoney } from "@/lib/currency/currencies";
import { safeDecimal } from "@/lib/money/decimal";
import { MONEY_SCALE } from "@/lib/money/totals";
import { matchSavedItems } from "../../model/device-lists";
import { useReceiptStore } from "../../store/use-receipt-store";

/** Show a search box once the list is longer than this. */
const SEARCH_THRESHOLD = 8;

/** The user's own price list: tap an item to add it to this receipt. */
export function SavedItemsSection() {
  const savedItems = useReceiptStore((s) => s.savedItems);
  const currency = useReceiptStore((s) => s.draft.details.currency);
  const locale = useReceiptStore((s) => s.draft.details.locale);
  const addSavedItem = useReceiptStore((s) => s.addSavedItem);
  const removeSavedItem = useReceiptStore((s) => s.removeSavedItem);
  const [query, setQuery] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  if (savedItems.length === 0) return null;
  const shown = matchSavedItems(savedItems, query);
  const price = (unitPrice: string): string => formatMoney(safeDecimal(unitPrice, MONEY_SCALE), currency, locale);

  return (
    <Section
      title="My items"
      description="Saved on this device. Tap one to add it to this receipt."
      aside={
        <button type="button" className="btn btn--link" onClick={() => setIsEditing((v) => !v)} aria-pressed={isEditing}>
          {isEditing ? "Done" : "Edit list"}
        </button>
      }
    >
      {savedItems.length > SEARCH_THRESHOLD && (
        <TextField label="Find an item" value={query} onChange={setQuery} placeholder="Type to search" maxLength={100} />
      )}
      <ul className="chips" aria-label="My items">
        {shown.map((saved) => (
          <li key={saved.id} className="chip">
            {isEditing ? (
              <button
                type="button"
                className="chip__btn chip__btn--remove"
                onClick={() => removeSavedItem(saved.id)}
                aria-label={`Remove ${saved.description} from my items`}
              >
                <span className="chip__text">{saved.description}</span>
                <span aria-hidden="true">✕</span>
              </button>
            ) : (
              <button
                type="button"
                className="chip__btn"
                onClick={() => addSavedItem(saved.id)}
                aria-label={`Add ${saved.description}, ${price(saved.unitPrice)}`}
              >
                <span aria-hidden="true">+</span>
                <span className="chip__text">{saved.description}</span>
                <span className="chip__price">{price(saved.unitPrice)}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="field__hint">No saved item matches “{query}”.</p>}
    </Section>
  );
}
