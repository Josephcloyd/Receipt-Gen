"use client";

import { useMemo } from "react";
import { SelectField, TextField } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { Segmented } from "@/components/ui/Segmented";
import type { TaxMode } from "@/lib/money/totals";
import { deriveReceipt } from "../../model/derive";
import { isItemSaved } from "../../model/device-lists";
import { decimalInput } from "../items/decimal-input";
import { PartialPaymentSection } from "../items/PartialPaymentSection";
import { SavedItemsSection } from "../items/SavedItemsSection";
import type { LineItem } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";

const TAX_OPTIONS: ReadonlyArray<{ value: TaxMode; label: string }> = [
  { value: "none", label: "No tax" },
  { value: "vat_inclusive", label: "VAT inclusive (price includes VAT)" },
  { value: "vat_exclusive", label: "VAT exclusive (VAT added on top)" },
  { value: "vat_exempt", label: "VAT-exempt" },
  { value: "zero_rated", label: "Zero-rated" },
];

type ItemRowProps = {
  item: LineItem;
  index: number;
  count: number;
  amountText: string;
};

function ItemRow({ item, index, count, amountText }: ItemRowProps) {
  const updateItem = useReceiptStore((s) => s.updateItem);
  const moveItem = useReceiptStore((s) => s.moveItem);
  const removeItem = useReceiptStore((s) => s.removeItem);
  const saveItemToList = useReceiptStore((s) => s.saveItemToList);
  const isSaved = useReceiptStore((s) => isItemSaved(s.savedItems, item));
  const n = index + 1;
  const canSave = item.description.trim() !== "";

  return (
    <li className="item">
      <div className="item__head">
        <span className="item__num">#{n}</span>
        <div className="item__tools">
          <button type="button" className="icon-btn" onClick={() => moveItem(item.id, -1)} disabled={index === 0} aria-label={`Move item ${n} up`}>
            ↑
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => moveItem(item.id, 1)}
            disabled={index === count - 1}
            aria-label={`Move item ${n} down`}
          >
            ↓
          </button>
          <button type="button" className="icon-btn icon-btn--danger" onClick={() => removeItem(item.id)} aria-label={`Remove item ${n}`}>
            ✕
          </button>
        </div>
      </div>
      <TextField
        label="Description"
        value={item.description}
        onChange={(description) => updateItem(item.id, { description })}
        maxLength={1000}
      />
      <div className="item__nums">
        <TextField label="Qty" inputMode="decimal" value={item.qty} onChange={(qty) => updateItem(item.id, { qty: decimalInput(qty) })} />
        <TextField
          label="Unit price"
          inputMode="decimal"
          value={item.unitPrice}
          onChange={(unitPrice) => updateItem(item.id, { unitPrice: decimalInput(unitPrice) })}
        />
        <div className="field">
          <span className="field__label">Amount</span>
          <output className="item__amount">{amountText}</output>
        </div>
      </div>
      {canSave && (
        <div className="item__save">
          {isSaved ? (
            <span className="item__saved">✓ In my items</span>
          ) : (
            <button type="button" className="btn btn--link" onClick={() => saveItemToList(item.id)}>
              Save to my items
            </button>
          )}
        </div>
      )}
    </li>
  );
}

function TotalsSettingsSection() {
  const totals = useReceiptStore((s) => s.draft.totals);
  const update = useReceiptStore((s) => s.updateTotals);
  const needsRate = totals.taxMode === "vat_inclusive" || totals.taxMode === "vat_exclusive";

  return (
    <Section title="Discount & tax">
      <div className="grid2">
        <Segmented
          legend="Discount type"
          value={totals.discountType}
          options={[
            { value: "fixed", label: "Amount" },
            { value: "percent", label: "Percent" },
          ]}
          onChange={(discountType) => update({ discountType })}
        />
        <TextField
          label={totals.discountType === "percent" ? "Discount (%)" : "Discount amount"}
          inputMode="decimal"
          value={totals.discountValue}
          onChange={(v) => update({ discountValue: decimalInput(v) })}
        />
        <SelectField label="Tax" value={totals.taxMode} options={TAX_OPTIONS} onChange={(taxMode) => update({ taxMode })} />
        {needsRate && (
          <TextField label="VAT rate (%)" inputMode="decimal" value={totals.taxRate} onChange={(v) => update({ taxRate: decimalInput(v) })} />
        )}
        <TextField
          label="Withholding tax (%)"
          hint="Optional. Computed on the amount net of VAT."
          inputMode="decimal"
          value={totals.withholdingRate}
          onChange={(v) => update({ withholdingRate: decimalInput(v) })}
        />
      </div>
    </Section>
  );
}

export function ItemsStep() {
  const draft = useReceiptStore((s) => s.draft);
  const addItem = useReceiptStore((s) => s.addItem);
  const derived = useMemo(() => deriveReceipt(draft), [draft]);

  return (
    <>
      <SavedItemsSection />
      <Section
        title="Items"
        description="Long descriptions wrap. Many items continue on extra pages automatically."
        aside={<span className="pill">{draft.items.length} item(s)</span>}
      >
        <ol className="items">
          {draft.items.map((item, index) => (
            <ItemRow key={item.id} item={item} index={index} count={draft.items.length} amountText={derived.lines[index]?.amountText ?? ""} />
          ))}
        </ol>
        <button type="button" className="btn btn--secondary btn--block" onClick={addItem}>
          + Add item
        </button>
      </Section>

      <TotalsSettingsSection />

      <Section title="Total">
        <dl className="sum">
          <div>
            <dt>Subtotal</dt>
            <dd>{derived.money(derived.totals.subtotal)}</dd>
          </div>
          <div className="sum__total">
            <dt>Total</dt>
            <dd>{derived.money(derived.totals.total)}</dd>
          </div>
        </dl>
        <p className="sum__words">{derived.amountWords}</p>
      </Section>

      <PartialPaymentSection derived={derived} />
    </>
  );
}
