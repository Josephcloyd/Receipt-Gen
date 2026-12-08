"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PAPER } from "../document/paper";
import type { ReceiptDraft } from "../model/types";
import { useReceiptStore } from "../store/use-receipt-store";
import { PdfStage } from "./PdfStage";
import { pdfFileName } from "./pdf-file";
import { pagesToPdf } from "./render-pdf";

/** A PDF that takes longer than this is abandoned so the buttons never stay stuck. */
export const EXPORT_TIMEOUT_MS = 45_000;

type Key = { readonly draft: ReceiptDraft; readonly showDraftMark: boolean };

type Job = Key & {
  readonly controller: AbortController;
  readonly resolve: (file: File) => void;
};

type Made = Key & { readonly file: File };

export type PdfExport = {
  /** Mount this somewhere; it renders the off-screen pages while a PDF is being made. */
  readonly stage: ReactNode;
  /** The PDF of the current receipt, made on this device (reused until anything changes). */
  readonly getPdf: () => Promise<File>;
  /** The PDF already made for the current receipt, if any: lets Share run inside the tap. */
  readonly readyFile: File | null;
  readonly isBusy: boolean;
  /** The last attempt for this exact receipt failed (so it is not retried automatically). */
  readonly hasFailed: boolean;
};

// The store replaces the draft object on every edit, so identity tells us it is unchanged.
const sameKey = (a: Key | null, b: Key): boolean =>
  a !== null && a.draft === b.draft && a.showDraftMark === b.showDraftMark;

export function usePdfExport(showDraftMark: boolean): PdfExport {
  const draft = useReceiptStore((s) => s.draft);
  const [job, setJob] = useState<Job | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState<Key | null>(null);
  const jobRef = useRef<Job | null>(null);

  const current: Key = { draft, showDraftMark };
  const readyFile = made && sameKey(made, current) ? made.file : null;

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  // Leaving the Review step cancels a PDF in progress; its promise rejects with AbortError.
  useEffect(() => () => jobRef.current?.controller.abort(new DOMException("Export cancelled", "AbortError")), []);

  const getPdf = useCallback((): Promise<File> => {
    if (readyFile) return Promise.resolve(readyFile);
    return new Promise<File>((resolve, reject) => {
      const controller = new AbortController();
      const key: Key = { draft, showDraftMark };
      const timer = setTimeout(
        () => controller.abort(new DOMException("Making the PDF took too long", "TimeoutError")),
        EXPORT_TIMEOUT_MS,
      );
      // Every failure ends here: errors, the time limit and cancelling all abort the job.
      controller.signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          const reason: unknown = controller.signal.reason;
          if (!(reason instanceof DOMException && reason.name === "AbortError")) setFailed(key);
          setJob((active) => (active?.controller === controller ? null : active));
          reject(reason);
        },
        { once: true },
      );
      const done = (file: File): void => {
        clearTimeout(timer);
        resolve(file);
      };
      setFailed(null);
      setJob({ ...key, controller, resolve: done });
    });
  }, [draft, showDraftMark, readyFile]);

  const handleError = useCallback(
    (error: unknown) => job?.controller.abort(error instanceof DOMException ? error : new DOMException(String(error), "EncodingError")),
    [job],
  );

  const handleReady = useCallback(
    (pages: HTMLElement[]) => {
      if (!job) return;
      const { controller } = job;
      const paper = PAPER[job.draft.layout.paperSize];
      const name = pdfFileName(job.draft.details.docTitle, job.draft.details.number);
      pagesToPdf(pages, paper, controller.signal)
        .then((blob) => {
          if (controller.signal.aborted) return;
          const file = new File([blob], name, { type: "application/pdf" });
          setMade({ draft: job.draft, showDraftMark: job.showDraftMark, file });
          setJob(null);
          job.resolve(file);
        })
        .catch(handleError);
    },
    [job, handleError],
  );

  const stage = job ? (
    <PdfStage draft={job.draft} showDraftMark={job.showDraftMark} onReady={handleReady} onError={handleError} />
  ) : null;

  return {
    stage,
    getPdf,
    readyFile,
    isBusy: job !== null,
    hasFailed: sameKey(failed, current),
  };
}
