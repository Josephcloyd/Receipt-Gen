/* eslint-disable @next/next/no-img-element -- watermark logo is an in-memory data URL */
import type { ReceiptView } from "./view";

const WATERMARK_TEXT = { paid: "PAID", partial: "PARTIAL", copy: "COPY", duplicate: "DUPLICATE" } as const;

export function Watermark({ view }: { view: ReceiptView }) {
  const { watermark } = view.draft.layout;
  const logo = view.draft.branding.logo;

  if (view.voidMark) {
    return (
      <div className="rcpt-watermark" aria-hidden="true">
        <span className="rcpt-watermark__text rcpt-watermark__text--void">VOID</span>
      </div>
    );
  }
  if (view.draftMark) {
    return (
      <div className="rcpt-watermark" aria-hidden="true">
        <span className="rcpt-watermark__text rcpt-watermark__text--draft">DRAFT</span>
      </div>
    );
  }
  if (watermark === "none" || (watermark === "logo" && !logo)) return null;

  return (
    <div className="rcpt-watermark" aria-hidden="true">
      {watermark === "logo" && logo ? (
        <img className="rcpt-watermark__logo" src={logo.dataUrl} alt="" />
      ) : (
        <span className="rcpt-watermark__text">{WATERMARK_TEXT[watermark as keyof typeof WATERMARK_TEXT]}</span>
      )}
    </div>
  );
}

type PageFooterProps = {
  view: ReceiptView;
  pageNumber: number;
  pageCount: number;
  copyLabel: string | null;
  continues: boolean;
};

/** Bottom line of every page: copy label / continuation note and "Page X of Y". */
export function PageFooter({ view, pageNumber, pageCount, copyLabel, continues }: PageFooterProps) {
  const left = [copyLabel, continues ? "Continued on next page…" : null].filter(Boolean).join(" · ");
  return (
    <div className="rcpt-pagefoot" data-m="pagefoot">
      <span className="rcpt-copy">{left || " "}</span>
      <span>
        {pageCount > 1 ? `${view.label("page")} ${pageNumber} ${view.label("of")} ${pageCount}` : " "}
      </span>
    </div>
  );
}
