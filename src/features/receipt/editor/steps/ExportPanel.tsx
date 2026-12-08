"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Section } from "@/components/ui/Section";
import { saveFile } from "../../export/save-file";
import { canShareFiles, shareOutcome } from "../../export/share";
import { usePdfExport } from "../../export/use-pdf-export";
import type { ReceiptDraft } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";

type Props = {
  /** Verified and nothing missing: the only state in which the receipt may be sent. */
  isReady: boolean;
  onPrint: () => void;
};

type Tone = "ok" | "info" | "error";
/** A message about one version of the receipt: any edit makes it stale, so it disappears. */
type Notice = { readonly draft: ReceiptDraft; readonly tone: Tone; readonly text: string };

const TEXT = {
  pdfFailed: "Couldn't make the PDF on this device. Try again, or use Print and choose “Save as PDF”.",
  shareFailed: "Couldn't open sharing. Use Download PDF, then attach the file in Messenger or email.",
  tapAgain: "Your PDF is ready. Tap “Send to customer” again to share it.",
  downloaded: "PDF saved to your downloads.",
  shared: "Sent. Your customer has the PDF.",
} as const;

// Web Share support never changes while the page is open.
const subscribeNever = (): (() => void) => () => undefined;

export function ExportPanel({ isReady, onPrint }: Props) {
  const draft = useReceiptStore((s) => s.draft);
  const pdf = usePdfExport(!isReady);
  const canShare = useSyncExternalStore(subscribeNever, canShareFiles, () => false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const canSend = isReady && canShare;
  const { getPdf, readyFile, isBusy, hasFailed } = pdf;

  // Make the PDF as soon as the receipt is ready to send. Phones (iOS Safari especially) only
  // allow sharing straight after a tap, so the file must exist before "Send to customer".
  useEffect(() => {
    if (!canSend || readyFile || isBusy || hasFailed) return;
    getPdf().catch(() => undefined); // a failure shows through hasFailed below
  }, [canSend, readyFile, isBusy, hasFailed, getPdf]);

  const say = (tone: Tone, text: string): void => setNotice({ draft, tone, text });

  async function download(): Promise<void> {
    if (isBusy) return;
    setNotice(null);
    try {
      saveFile(await getPdf());
      say("ok", TEXT.downloaded);
    } catch {
      say("error", TEXT.pdfFailed);
    }
  }

  async function sendFile(file: File): Promise<void> {
    try {
      await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, "") });
      say("ok", TEXT.shared);
    } catch (error) {
      const outcome = shareOutcome(error);
      if (outcome === "tap-again") say("info", TEXT.tapAgain);
      if (outcome === "failed") say("error", TEXT.shareFailed);
    }
  }

  function send(): void {
    if (isBusy) return;
    setNotice(null);
    // Share inside this tap when the PDF is ready (the usual case, thanks to the effect above).
    if (readyFile) {
      void sendFile(readyFile);
      return;
    }
    getPdf().then(sendFile, () => say("error", TEXT.pdfFailed));
  }

  const visibleNotice = notice && notice.draft === draft ? notice : null;
  const failure = hasFailed && !visibleNotice ? TEXT.pdfFailed : null;
  const description = isReady
    ? "Your receipt is ready to send."
    : "Not verified yet: anything you download or print now carries a DRAFT watermark.";

  return (
    <Section title="Send or save" description={description}>
      <div className="row">
        {canSend && (
          <button type="button" className="btn btn--primary" onClick={send} aria-disabled={isBusy}>
            Send to customer
          </button>
        )}
        <button
          type="button"
          className={`btn ${isReady && !canSend ? "btn--primary" : "btn--secondary"}`}
          onClick={download}
          aria-disabled={isBusy}
        >
          Download PDF
        </button>
        <button type="button" className="btn btn--ghost" onClick={onPrint} aria-disabled={isBusy}>
          Print
        </button>
      </div>

      <p className="field__hint" role="status">
        {isBusy ? "Making your PDF on this device…" : ""}
        {visibleNotice && visibleNotice.tone !== "error" ? visibleNotice.text : ""}
      </p>
      {(visibleNotice?.tone === "error" || failure) && (
        <p className="notice notice--warn" role="alert">
          {visibleNotice?.text ?? failure}
        </p>
      )}
      {canShare && !isReady && (
        <p className="field__hint">Finish the checks above to send it straight to your customer.</p>
      )}
      <p className="field__hint">
        {canSend ? "Send to customer opens Messenger, Viber, email and more. " : ""}
        The PDF is made on this device and never uploaded. To print, choose your printer, or “Save as PDF”, with margins
        set to “None”.
      </p>
      {pdf.stage}
    </Section>
  );
}
