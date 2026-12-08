"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PX_PER_MM } from "../../document/paper";
import { ReceiptDocument } from "../../document/ReceiptDocument";
import { buildView } from "../../document/view";
import { isVoidMarkShown } from "../../history/record-to-history";
import type { Signatory } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";
import { DraggableSignature } from "./DraggableSignature";

type Props = {
  /** True when the receipt has not been verified, or still has problems. */
  showDraftMark: boolean;
};

/** Space kept around the page inside the preview pane (px). */
const GUTTER_PX = 32;

/**
 * Live preview at true physical size, scaled down with a CSS transform to fit
 * the pane. Print CSS removes the transform, so this same DOM is what prints.
 */
export function PreviewPane({ showDraftMark }: Props) {
  const draft = useReceiptStore((s) => s.draft);
  const showVoidMark = useReceiptStore(isVoidMarkShown);
  const view = useMemo(() => buildView(draft, showDraftMark, showVoidMark), [draft, showDraftMark, showVoidMark]);

  const frameRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);

  useEffect(() => {
    const frame = frameRef.current;
    const content = contentRef.current;
    if (!frame || !content) return undefined;
    // offsetHeight ignores transforms, so this is the unscaled document height.
    const observer = new ResizeObserver(() => {
      setFrameWidth(frame.clientWidth);
      setContentHeight(content.offsetHeight);
    });
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const pageWidthPx = view.paper.widthMm * PX_PER_MM;
  const scale = frameWidth > 0 ? Math.min(1, (frameWidth - GUTTER_PX) / pageWidthPx) : 1;

  const renderSignature = (signatory: Signatory) => (
    <DraggableSignature
      signatory={signatory}
      role={signatory === draft.approvedBy ? "approvedBy" : "receivedBy"}
      previewScale={scale}
    />
  );

  const sizerStyle: CSSProperties = {
    width: pageWidthPx * scale,
    height: contentHeight > 0 ? contentHeight * scale : undefined,
  };
  const scalerStyle: CSSProperties = { width: pageWidthPx, transform: `scale(${scale})` };

  return (
    <div ref={frameRef} className="preview" role="region" aria-label="Receipt preview">
      <div className="preview__sizer" style={sizerStyle}>
        <div ref={contentRef} className="preview__scaler" style={scalerStyle}>
          <ReceiptDocument view={view} renderSignature={renderSignature} />
        </div>
      </div>
    </div>
  );
}
