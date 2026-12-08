"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Section } from "@/components/ui/Section";
import { Segmented } from "@/components/ui/Segmented";
import type { ExportFormat } from "../../export/pdf-file";
import { saveFiles } from "../../export/save-file";
import { canShareFiles, shareOutcome } from "../../export/share";
import { useReceiptExport } from "../../export/use-receipt-export";
import { recordToHistory } from "../../history/record-to-history";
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

const FORMATS: ReadonlyArray<{ value: ExportFormat; label: string }> = [
  { value: "image", label: "Image" },
  { value: "pdf", label: "PDF" },
];

const FORMAT_HINT: Readonly<Record<ExportFormat, string>> = {
  image: "Shows right in the chat on Messenger and Viber.",
  pdf: "Best for email, printing and keeping records.",
};

const NOUN: Readonly<Record<ExportFormat, string>> = { image: "image", pdf: "PDF" };

const TEXT = {
  failed: (format: ExportFormat) =>
    `Couldn't make the ${NOUN[format]} on this device. Try again, or use Print and choose “Save as PDF”.`,
  shareFailed: "Couldn't open sharing. Use Download, then attach the file in Messenger or email.",
  tapAgain: "Your receipt is ready. Tap “Send to customer” again to share it.",
  downloaded: (files: readonly File[]) =>
    files.length > 1 ? `${files.length} images saved to your downloads.` : `${files[0]?.name ?? "File"} saved to your downloads.`,
  shared: "Sent. Your customer has the receipt.",
} as const;

// Web Share support never changes while the page is open.
const subscribeNever = (): (() => void) => () => undefined;
const canShareImages = (): boolean => canShareFiles("image/jpeg");
const canSharePdf = (): boolean => canShareFiles("application/pdf");

export function ExportPanel({ isReady, onPrint }: Props) {
  const draft = useReceiptStore((s) => s.draft);
  const [format, setFormat] = useState<ExportFormat>("image");
  const exporter = useReceiptExport(format, !isReady);
  const canShareImage = useSyncExternalStore(subscribeNever, canShareImages, () => false);
  const canSharePdfFile = useSyncExternalStore(subscribeNever, canSharePdf, () => false);
  const canShare = format === "image" ? canShareImage : canSharePdfFile;
  const [notice, setNotice] = useState<Notice | null>(null);
  const canSend = isReady && canShare;
  const { getFiles, readyFiles, isBusy, hasFailed } = exporter;
  const recordPayer = useReceiptStore((s) => s.recordPayer);
  const keepHistory = useReceiptStore((s) => s.keepHistory);

  // A finished receipt that reached the customer (or the downloads folder) is remembered.
  // `draft` and `isReady` are this render's values: the ones the file was made from,
  // even if the user edits while it is being made.
  function markIssued(): void {
    if (!isReady) return;
    recordPayer();
    void recordToHistory(draft);
  }

  // Make the files as soon as the receipt is ready to send. Phones (iOS Safari especially)
  // only allow sharing straight after a tap, so they must exist before "Send to customer".
  useEffect(() => {
    if (!canSend || readyFiles || isBusy || hasFailed) return;
    getFiles().catch(() => undefined); // a failure shows through hasFailed below
  }, [canSend, readyFiles, isBusy, hasFailed, getFiles]);

  const say = (tone: Tone, text: string): void => setNotice({ draft, tone, text });

  async function download(): Promise<void> {
    if (isBusy) return;
    setNotice(null);
    try {
      const files = await getFiles();
      await saveFiles(files);
      say("ok", TEXT.downloaded(files));
      markIssued();
    } catch {
      say("error", TEXT.failed(format));
    }
  }

  async function sendFiles(files: File[]): Promise<void> {
    try {
      await navigator.share({ files, title: draft.details.docTitle || "Receipt" });
      say("ok", TEXT.shared);
      markIssued();
    } catch (error) {
      const outcome = shareOutcome(error);
      if (outcome === "tap-again") say("info", TEXT.tapAgain);
      if (outcome === "failed") say("error", TEXT.shareFailed);
    }
  }

  function send(): void {
    if (isBusy) return;
    setNotice(null);
    // Share inside this tap when the files are ready (the usual case, thanks to the effect above).
    if (readyFiles) {
      void sendFiles(readyFiles);
      return;
    }
    getFiles().then(sendFiles, () => say("error", TEXT.failed(format)));
  }

  const visibleNotice = notice && notice.draft === draft ? notice : null;
  const failure = hasFailed && !visibleNotice ? TEXT.failed(format) : null;
  const description = isReady
    ? "Your receipt is ready to send."
    : "Not verified yet: anything you download or print now carries a DRAFT watermark.";

  return (
    <Section title="Send or save" description={description}>
      <Segmented legend="Send as" value={format} options={FORMATS} onChange={setFormat} />
      <p className="field__hint">{FORMAT_HINT[format]}</p>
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
          Download {NOUN[format]}
        </button>
        <button type="button" className="btn btn--ghost" onClick={onPrint} aria-disabled={isBusy}>
          Print
        </button>
      </div>

      <p className="field__hint" role="status">
        {isBusy ? `Making your ${NOUN[format]} on this device…` : ""}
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
        Files are made on this device and never uploaded. To print, choose your printer, or “Save as PDF”, with margins
        set to “None”.
      </p>
      {keepHistory && isReady && (
        <p className="field__hint">A copy goes into History on this device when you send, download or print it.</p>
      )}
      {exporter.stage}
    </Section>
  );
}
