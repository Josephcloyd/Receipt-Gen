/* eslint-disable @next/next/no-img-element -- receipt images are local data URLs, not optimizable assets */
import type { ReceiptView } from "./view";

/** Logo box height in mm at 100% scale, per paper type. */
const LOGO_BASE_MM = { full: 20, half: 14, roll: 12 } as const;

function logoBoxMm(view: ReceiptView): { height: number; maxWidth: number } {
  const base = view.roll ? LOGO_BASE_MM.roll : view.paper.widthMm < 150 ? LOGO_BASE_MM.half : LOGO_BASE_MM.full;
  const height = (base * view.draft.branding.logoScale) / 100;
  return { height, maxWidth: Math.min(height * 3, view.paper.widthMm * 0.45) };
}

function BuiltHeader({ view }: { view: ReceiptView }) {
  const b = view.draft.branding;
  const box = logoBoxMm(view);
  const contactLine = [b.contact, b.email, b.website].filter((v) => v.trim() !== "").join(" · ");
  const position = view.roll ? "center" : b.logoPosition;

  return (
    <header className={`rcpt-header rcpt-header--${position}`}>
      {b.logo && (
        <img
          className="rcpt-logo"
          src={b.logo.dataUrl}
          alt={`${b.businessName} logo`}
          style={{ height: `${box.height}mm`, maxWidth: `${box.maxWidth}mm` }}
        />
      )}
      <div className="rcpt-biz">
        <h1 className="rcpt-biz__name">{b.businessName || "Your Business Name"}</h1>
        {b.tagline && <p className="rcpt-biz__tagline">{b.tagline}</p>}
        {b.address && <p className="rcpt-biz__meta">{b.address}</p>}
        {contactLine && <p className="rcpt-biz__meta">{contactLine}</p>}
        {b.tin && (
          <p className="rcpt-biz__meta">
            {view.label("tin")}: {b.tin}
          </p>
        )}
      </div>
    </header>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rcpt-field">
      <span className="rcpt-field__label">{label}:</span>
      <span className="rcpt-field__value">{value || " "}</span>
    </div>
  );
}

/** Repeated at the top of every page: business header, title/number, payer. */
export function ReceiptHeader({ view }: { view: ReceiptView }) {
  const { branding, details } = view.draft;
  const { derived, label } = view;
  const dateTime = [derived.dateText, derived.timeText].filter(Boolean).join(" ");

  return (
    <div data-m="header">
      {branding.headerMode === "image" && branding.headerImage ? (
        <img className="rcpt-banner" src={branding.headerImage.dataUrl} alt={`${branding.businessName} header`} />
      ) : (
        <BuiltHeader view={view} />
      )}

      <div className="rcpt-titlebar">
        <h2 className="rcpt-title">{details.docTitle || "Receipt"}</h2>
        <div className="rcpt-number">
          {label("receiptNo")} <span>{details.number || "—"}</span>
        </div>
      </div>

      <div className="rcpt-parties">
        <Field label={label("receivedFrom")} value={details.payerName} />
        <Field label={label("date")} value={dateTime} />
        {details.payerAddress && <Field label={label("address")} value={details.payerAddress} />}
        {details.payerTin && <Field label={label("tin")} value={details.payerTin} />}
      </div>
    </div>
  );
}
