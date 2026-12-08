"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PAPER } from "../document/paper";
import type { ReceiptDraft } from "../model/types";
import { isVoidMarkShown } from "../history/record-to-history";
import { useReceiptStore } from "../store/use-receipt-store";
import { PdfStage } from "./PdfStage";
import { exportFileNames, type ExportFormat } from "./pdf-file";
import { pagesToImages, pagesToPdf } from "./render-pdf";

/** An export that takes longer than this is abandoned so the buttons never stay stuck. */
export const EXPORT_TIMEOUT_MS = 45_000;

type Key = {
  readonly draft: ReceiptDraft;
  readonly showDraftMark: boolean;
  readonly showVoidMark: boolean;
  readonly format: ExportFormat;
};

type Job = Key & {
  readonly controller: AbortController;
  readonly resolve: (files: File[]) => void;
};

type Made = Key & { readonly files: File[] };

export type ReceiptExport = {
  /** Mount this somewhere; it renders the off-screen pages while files are being made. */
  readonly stage: ReactNode;
  /** The current receipt as a PDF or as page images, made on this device (reused until anything changes). */
  readonly getFiles: () => Promise<File[]>;
  /** The files already made for the current receipt, if any: lets Share run inside the tap. */
  readonly readyFiles: File[] | null;
  readonly isBusy: boolean;
  /** The last attempt for this exact receipt and format failed (so it is not retried automatically). */
  readonly hasFailed: boolean;
};

// The store replaces the draft object on every edit, so identity tells us it is unchanged.
const sameKey = (a: Key | null, b: Key): boolean =>
  a !== null &&
  a.draft === b.draft &&
  a.showDraftMark === b.showDraftMark &&
  a.showVoidMark === b.showVoidMark &&
  a.format === b.format;

const keyOf = (job: Job): Key => ({
  draft: job.draft,
  showDraftMark: job.showDraftMark,
  showVoidMark: job.showVoidMark,
  format: job.format,
});

async function makeFiles(job: Job, pages: HTMLElement[]): Promise<File[]> {
  const paper = PAPER[job.draft.layout.paperSize];
  const { docTitle, number } = job.draft.details;
  const { signal } = job.controller;
  if (job.format === "pdf") {
    const [name] = exportFileNames(docTitle, number, "pdf", pages.length);
    return [new File([await pagesToPdf(pages, paper, signal)], name, { type: "application/pdf" })];
  }
  const images = await pagesToImages(pages, paper, signal);
  const names = exportFileNames(docTitle, number, "image", images.length);
  return images.map((image, i) => new File([image], names[i], { type: "image/jpeg" }));
}

export function useReceiptExport(format: ExportFormat, showDraftMark: boolean): ReceiptExport {
  const draft = useReceiptStore((s) => s.draft);
  const showVoidMark = useReceiptStore(isVoidMarkShown);
  const [job, setJob] = useState<Job | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState<Key | null>(null);
  const jobRef = useRef<Job | null>(null);

  const current: Key = { draft, showDraftMark, showVoidMark, format };
  const readyFiles = made && sameKey(made, current) ? made.files : null;

  useEffect(() => {
    jobRef.current = job;
  }, [job]);

  // Leaving the Review step cancels an export in progress; its promise rejects with AbortError.
  useEffect(() => () => jobRef.current?.controller.abort(new DOMException("Export cancelled", "AbortError")), []);

  const getFiles = useCallback((): Promise<File[]> => {
    if (readyFiles) return Promise.resolve(readyFiles);
    return new Promise<File[]>((resolve, reject) => {
      const controller = new AbortController();
      const key: Key = { draft, showDraftMark, showVoidMark, format };
      const timer = setTimeout(
        () => controller.abort(new DOMException("Making the file took too long", "TimeoutError")),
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
      const done = (files: File[]): void => {
        clearTimeout(timer);
        resolve(files);
      };
      setFailed(null);
      setJob({ ...key, controller, resolve: done });
    });
  }, [draft, showDraftMark, showVoidMark, format, readyFiles]);

  const handleError = useCallback(
    (error: unknown) =>
      job?.controller.abort(error instanceof DOMException ? error : new DOMException(String(error), "EncodingError")),
    [job],
  );

  const handleReady = useCallback(
    (pages: HTMLElement[]) => {
      if (!job) return;
      makeFiles(job, pages)
        .then((files) => {
          if (job.controller.signal.aborted) return;
          setMade({ ...keyOf(job), files });
          setJob(null);
          job.resolve(files);
        })
        .catch(handleError);
    },
    [job, handleError],
  );

  const stage = job ? (
    <PdfStage
      draft={job.draft}
      showDraftMark={job.showDraftMark}
      showVoidMark={job.showVoidMark}
      onReady={handleReady}
      onError={handleError}
    />
  ) : null;

  return {
    stage,
    getFiles,
    readyFiles,
    isBusy: job !== null,
    hasFailed: sameKey(failed, current),
  };
}
