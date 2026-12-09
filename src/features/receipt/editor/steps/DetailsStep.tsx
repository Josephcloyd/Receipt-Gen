"use client";

import { Checkbox, SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { CURRENCIES } from "@/lib/currency/currencies";
import { DOC_TITLE_PRESETS, PAYMENT_METHOD_LABELS } from "../../model/defaults";
import { matchPayers } from "../../model/device-lists";
import { PAYMENT_FIELDS, PAYMENT_FIELD_LABELS } from "../../model/payment";
import { PAYMENT_METHODS } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";

const LOCALES = [
  { value: "en-PH", label: "English (Philippines)" },
  { value: "en-US", label: "English (United States)" },
  { value: "en-GB", label: "English (United Kingdom)" },
  { value: "en-AU", label: "English (Australia)" },
  { value: "en-SG", label: "English (Singapore)" },
  { value: "de-DE", label: "Deutsch (Deutschland)" },
  { value: "fr-FR", label: "Français (France)" },
  { value: "es-ES", label: "Español (España)" },
] as const;

function DocumentSection() {
  const details = useReceiptStore((s) => s.draft.details);
  const prefix = useReceiptStore((s) => s.draft.branding.numberPrefix);
  const updateDetails = useReceiptStore((s) => s.updateDetails);
  const updateBranding = useReceiptStore((s) => s.updateBranding);
  const assignNextNumber = useReceiptStore((s) => s.assignNextNumber);

  return (
    <Section title="Document">
      <TextField
        label="Document title"
        hint="Pick a preset or type your own."
        value={details.docTitle}
        onChange={(docTitle) => updateDetails({ docTitle })}
        list="doc-title-presets"
        maxLength={80}
      />
      <datalist id="doc-title-presets">
        {DOC_TITLE_PRESETS.map((title) => (
          <option key={title} value={title} />
        ))}
      </datalist>

      <div className="grid2">
        <TextField
          label="Number prefix"
          hint="Optional letters in front of the number, e.g. OR-. Leave blank for numbers only."
          value={prefix}
          onChange={(numberPrefix) => updateBranding({ numberPrefix: numberPrefix.replace(/[^A-Za-z0-9/_-]/g, "").slice(0, 12) })}
        />
        <div className="field">
          <TextField
            label="Receipt no."
            isRequired
            hint="Your prefix, then a running count, e.g. OR-001. You can type your own."
            value={details.number}
            onChange={(number) => updateDetails({ number: number.slice(0, 30) })}
          />
          <button type="button" className="btn btn--link" onClick={assignNextNumber}>
            Use next number
          </button>
        </div>
        <TextField label="Date" type="date" isRequired value={details.date} onChange={(date) => updateDetails({ date })} />
        <TextField label="Time (optional)" type="time" value={details.time} onChange={(time) => updateDetails({ time })} />
      </div>
    </Section>
  );
}

function RecentPayers({ query }: { query: string }) {
  const recentPayers = useReceiptStore((s) => s.recentPayers);
  const applyPayer = useReceiptStore((s) => s.applyPayer);
  const forgetPayer = useReceiptStore((s) => s.forgetPayer);
  const matches = matchPayers(recentPayers, query);
  if (matches.length === 0) return null;

  return (
    <div className="suggest">
      <span className="field__hint">{query.trim() ? "Matching payers" : "Recent payers"}</span>
      <ul className="chips" aria-label="Recent payers">
        {matches.map((payer) => (
          <li key={payer.name} className="chip">
            <button
              type="button"
              className="chip__btn"
              onClick={() => applyPayer(payer)}
              aria-label={`Use ${payer.name}${payer.address ? `, ${payer.address}` : ""}`}
            >
              <span className="chip__text">{payer.name}</span>
              {payer.address && <span className="chip__price">{payer.address.split("\n")[0]}</span>}
            </button>
            <button
              type="button"
              className="chip__forget"
              onClick={() => forgetPayer(payer.name)}
              aria-label={`Forget ${payer.name}`}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PayerSection() {
  const details = useReceiptStore((s) => s.draft.details);
  const update = useReceiptStore((s) => s.updateDetails);
  const rememberPayers = useReceiptStore((s) => s.rememberPayers);
  const setRememberPayers = useReceiptStore((s) => s.setRememberPayers);

  return (
    <Section title="Received from">
      <TextField
        label="Payer name"
        isRequired
        value={details.payerName}
        onChange={(payerName) => update({ payerName })}
        maxLength={200}
        autoComplete="off"
      />
      {rememberPayers && <RecentPayers query={details.payerName} />}
      <TextAreaField label="Address" rows={2} value={details.payerAddress} onChange={(payerAddress) => update({ payerAddress })} maxLength={500} />
      <TextField label="TIN (optional)" value={details.payerTin} onChange={(payerTin) => update({ payerTin })} maxLength={50} />
      <Checkbox
        label="Remember payers on this device"
        hint="Names, addresses and TINs are saved only in this browser, after you print. Turn off to erase them."
        checked={rememberPayers}
        onChange={setRememberPayers}
      />
    </Section>
  );
}

function PaymentSection() {
  const details = useReceiptStore((s) => s.draft.details);
  const update = useReceiptStore((s) => s.updateDetails);
  const updatePayment = useReceiptStore((s) => s.updatePaymentDetails);

  return (
    <Section title="Payment">
      <div className="grid2">
        <SelectField
          label="Currency"
          value={details.currency}
          options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.plural} (${c.symbol})` }))}
          onChange={(currency) => update({ currency })}
        />
        <SelectField
          label="Number & date format"
          value={details.locale}
          options={LOCALES}
          onChange={(locale) => update({ locale })}
        />
        <SelectField
          label="Payment method"
          value={details.paymentMethod}
          options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
          onChange={(paymentMethod) => update({ paymentMethod })}
        />
        {PAYMENT_FIELDS[details.paymentMethod].map((key) => (
          <TextField
            key={key}
            label={PAYMENT_FIELD_LABELS[key]}
            type={key === "checkDate" ? "date" : "text"}
            inputMode={key === "cardLast4" ? "numeric" : undefined}
            maxLength={key === "cardLast4" ? 4 : 120}
            value={details.paymentDetails[key]}
            onChange={(value) => updatePayment({ [key]: value })}
          />
        ))}
      </div>
      <TextField label="In payment of / Purpose" value={details.purpose} onChange={(purpose) => update({ purpose })} maxLength={500} />
      <TextAreaField label="Notes" rows={2} value={details.notes} onChange={(notes) => update({ notes })} maxLength={2000} />
    </Section>
  );
}

export function DetailsStep() {
  return (
    <>
      <DocumentSection />
      <PayerSection />
      <PaymentSection />
    </>
  );
}
