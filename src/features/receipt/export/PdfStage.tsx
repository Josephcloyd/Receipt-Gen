"use client";

import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { ReceiptDocument } from "../document/ReceiptDocument";
import { buildView } from "../document/view";
import type { ReceiptDraft } from "../model/types";

type Props = {
  draft: ReceiptDraft;
  showDraftMark: boolean;
  showVoidMark: boolean;
  /** Called once the pages are laid out, paginated and their fonts and images loaded. */
  onReady: (pages: HTMLElement[]) => void;
  onError: (error: unknown) => void;
};

const nextFrame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

async function settle(root: HTMLElement): Promise<void> {
  await document.fonts?.ready;
  const images = Array.from(root.querySelectorAll("img"), (img) => img.decode().catch(() => undefined));
  await Promise.all(images);
  // Fonts or images may change heights; let ReceiptDocument re-measure and re-paginate.
  await nextFrame();
  await nextFrame();
}

/**
 * An off-screen copy of the receipt at true size, made only while a PDF is being created.
 * Unlike the preview it has no drag handles, no scaling, and it is laid out even while the
 * preview is hidden (the mobile Edit view).
 */
export function PdfStage({ draft, showDraftMark, showVoidMark, onReady, onError }: Props) {
  const view = useMemo(() => buildView(draft, showDraftMark, showVoidMark), [draft, showDraftMark, showVoidMark]);
  const rootRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onReady, onError });

  useEffect(() => {
    callbacksRef.current = { onReady, onError };
  }, [onReady, onError]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    let isCancelled = false;
    settle(root)
      .then(() => {
        if (isCancelled) return;
        callbacksRef.current.onReady(Array.from(root.querySelectorAll<HTMLElement>(".rcpt-document > .rcpt-page")));
      })
      .catch((error: unknown) => {
        if (!isCancelled) callbacksRef.current.onError(error);
      });
    return () => {
      isCancelled = true;
    };
  }, []);

  return createPortal(
    <div ref={rootRef} className="pdf-stage" aria-hidden="true" inert>
      <ReceiptDocument view={view} />
    </div>,
    document.body,
  );
}
