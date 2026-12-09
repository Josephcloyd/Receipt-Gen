/* eslint-disable @next/next/no-img-element -- footer image is an in-memory data URL */
import type { ReactNode } from "react";
import { describePayment } from "../model/payment";
import type { Signatory } from "../model/types";
import { parseRichText } from "./rich-text";
import { SignatureBlock } from "./SignatureBlock";
import type { ReceiptView } from "./view";

type Props = {
  view: ReceiptView;
  renderSignature?: (signatory: Signatory) => ReactNode;
};

function TotalsTable({ view }: { view: ReceiptView }) {
  const { totals: t, money } = view.derived;
  const { taxMode, discountType, discountValue, taxRate, withholdingRate } = view.draft.totals;
  const { label } = view;
  const hasVat = taxMode === "vat_inclusive" || taxMode === "vat_exclusive";
  const vatBaseLabel =
    taxMode === "vat_exempt" ? label("vatExemptSales") : taxMode === "zero_rated" ? label("zeroRatedSales") : label("vatableSales");
  const discountLabel = discountType === "percent" ? `${label("discount")} (${discountValue}%)` : label("discount");

  return (
    <table className="rcpt-totals">
      <tbody>
        <tr>
          <td>{label("subtotal")}</td>
          <td>{money(t.subtotal)}</td>
        </tr>
        {t.discount > 0n && (
          <tr>
            <td>{discountLabel}</td>
            <td>-{money(t.discount)}</td>
          </tr>
        )}
        {taxMode !== "none" && (
          <tr>
            <td>{vatBaseLabel}</td>
            <td>{money(t.vatable)}</td>
          </tr>
        )}
        {hasVat && (
          <tr>
            <td>
              {label("vat")} ({taxRate}%)
            </td>
            <td>{money(t.vat)}</td>
          </tr>
        )}
        {t.withholding > 0n && (
          <tr>
            <td>
              {label("withholdingTax")} ({withholdingRate}%)
            </td>
            <td>-{money(t.withholding)}</td>
          </tr>
        )}
        <tr className="rcpt-total">
          <td>{label("total")}</td>
          <td>{money(t.total)}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** For one payment towards a larger amount: what was owed, what is paid, what is left. */
function BalanceTable({ view }: { view: ReceiptView }) {
  const { balance, money } = view.derived;
  const { label } = view;
  if (!balance) return null;
  const remaining = balance.remaining > 0n ? balance.remaining : 0n;

  return (
    <table className="rcpt-totals rcpt-balance">
      <tbody>
        <tr>
          <td>{label("totalDue")}</td>
          <td>{money(balance.totalDue)}</td>
        </tr>
        {balance.previouslyPaid > 0n && (
          <tr>
            <td>{label("previouslyPaid")}</td>
            <td>-{money(balance.previouslyPaid)}</td>
          </tr>
        )}
        <tr>
          <td>{label("thisPayment")}</td>
          <td>-{money(balance.thisPayment)}</td>
        </tr>
        <tr className="rcpt-total">
          <td>{label("balance")}</td>
          <td>{remaining === 0n ? label("fullyPaid") : money(remaining)}</td>
        </tr>
      </tbody>
    </table>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  if (value.trim() === "") return null;
  return (
    <p className="rcpt-info">
      <b>{label}:</b> {value}
    </p>
  );
}

function RichText({ source }: { source: string }) {
  return (
    <p>
      {parseRichText(source).map((line, i) => (
        <span key={i}>
          {i > 0 && <br />}
          {line.map((run, j) => {
            const content = run.bold ? <strong>{run.text}</strong> : run.text;
            return <span key={j}>{run.italic ? <em>{content}</em> : content}</span>;
          })}
        </span>
      ))}
    </p>
  );
}

function Footer({ view }: { view: ReceiptView }) {
  const b = view.draft.branding;
  const lines = [b.permitNo, b.atpRange, b.printerInfo, b.terms].filter((v) => v.trim() !== "");
  const custom =
    b.footerMode === "image" && b.footerImage ? (
      <img className="rcpt-footer__img" src={b.footerImage.dataUrl} alt="Footer" />
    ) : (
      b.footerText.trim() !== "" && <RichText source={b.footerText} />
    );

  return (
    <footer className="rcpt-footer">
      {b.thankYou && <p className="rcpt-thanks">{b.thankYou}</p>}
      {custom}
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {b.disclaimerEnabled && b.disclaimerText && <p className="rcpt-disclaimer">{b.disclaimerText}</p>}
    </footer>
  );
}

/** Last-page block: totals, amount in words, payment info, signatures, footer. */
export function ClosingBlock({ view, renderSignature }: Props) {
  const { details, receivedBy, approvedBy, partial, layout } = view.draft;
  const { label, derived } = view;

  return (
    <div className="rcpt-closing" data-m="closing">
      <div className="rcpt-closing-grid">
        <div>
          <p className="rcpt-words">
            <span className="rcpt-words__label">{label("amountInWords")}: </span>
            {derived.amountWords}
          </p>
          <Info label={label("paymentMethod")} value={describePayment(details.paymentMethod, details.paymentDetails)} />
          <Info label={label("purpose")} value={details.purpose} />
          <Info label={label("notes")} value={details.notes} />
          <Info label={label("firstReceipt")} value={partial.enabled ? partial.firstReceiptNo : ""} />
        </div>
        <div>
          <TotalsTable view={view} />
          <BalanceTable view={view} />
        </div>
      </div>

      {layout.showSignatures && (
        <div className="rcpt-signatures">
          {approvedBy && <SignatureBlock signatory={approvedBy} renderImage={renderSignature} />}
          <SignatureBlock signatory={receivedBy} renderImage={renderSignature} />
        </div>
      )}

      <Footer view={view} />
    </div>
  );
}
