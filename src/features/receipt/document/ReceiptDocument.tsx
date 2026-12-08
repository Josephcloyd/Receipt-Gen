"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Signatory } from "../model/types";
import { ClosingBlock } from "./ClosingBlock";
import { ItemsTable } from "./ItemsTable";
import { PageFooter, Watermark } from "./PageChrome";
import { paginate, type PageMetrics, type PageSlice } from "./paginate";
import { PX_PER_MM } from "./paper";
import { ReceiptHeader } from "./ReceiptHeader";
import type { ReceiptView } from "./view";
import "./receipt.css";

type Props = {
  view: ReceiptView;
  /** Editor hook: lets the preview render a draggable signature. */
  renderSignature?: (signatory: Signatory) => ReactNode;
};

type Measured = Omit<PageMetrics, "pageHeight"> & { pageHeight: number; rollHeightMm: number };

/** Absorbs sub-pixel rounding between the measurement layer and real pages. */
const SAFETY_PX = 4;
/** Roll length to use until the receipt has been measured. */
const DEFAULT_ROLL_MM = 200;

function PageShell({ view, children }: { view: ReceiptView; children: ReactNode }) {
  const className = `rcpt-page rcpt--${view.draft.layout.template}${view.roll ? " rcpt-page--roll" : ""}`;
  return (
    <section className={className} style={view.cssVars as CSSProperties}>
      <Watermark view={view} />
      <div className="rcpt-body">{children}</div>
    </section>
  );
}

function readMetrics(root: HTMLElement, roll: boolean): Measured {
  const height = (selector: string): number => (root.querySelector<HTMLElement>(selector)?.offsetHeight ?? 0);
  const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-m="all"] [data-m="row"]'), (el) => el.offsetHeight);
  const space = height('[data-m="space"]');
  const fullPage = root.querySelector<HTMLElement>('[data-m="all"]');

  return {
    pageHeight: roll ? Number.POSITIVE_INFINITY : space - SAFETY_PX,
    headerHeight: height('[data-m="all"] [data-m="header"]'),
    tableHeaderHeight: height('[data-m="all"] [data-m="thead"]'),
    pageFooterHeight: height('[data-m="all"] [data-m="pagefoot"]'),
    closingHeight: height('[data-m="all"] [data-m="closing"]'),
    rowHeights: rows,
    rollHeightMm: (fullPage?.offsetHeight ?? 0) / PX_PER_MM,
  };
}

const sameMetrics = (a: Measured | null, b: Measured): boolean =>
  a !== null &&
  a.pageHeight === b.pageHeight &&
  a.headerHeight === b.headerHeight &&
  a.tableHeaderHeight === b.tableHeaderHeight &&
  a.pageFooterHeight === b.pageFooterHeight &&
  a.closingHeight === b.closingHeight &&
  a.rollHeightMm === b.rollHeightMm &&
  a.rowHeights.length === b.rowHeights.length &&
  a.rowHeights.every((h, i) => h === b.rowHeights[i]);

/** Off-screen copy used only to measure real rendered heights. */
function MeasureLayer({ view }: { view: ReceiptView }) {
  return (
    <div className="rcpt-measure" aria-hidden="true">
      {!view.roll && (
        <PageShell view={view}>
          <div data-m="space" style={{ flex: "1 1 auto" }} />
        </PageShell>
      )}
      <div data-m="all">
        <PageShell view={view}>
          <ReceiptHeader view={view} />
          <ItemsTable view={view} lines={view.derived.lines} />
          <ClosingBlock view={view} />
          <PageFooter view={view} pageNumber={1} pageCount={2} copyLabel="X" continues />
        </PageShell>
      </div>
    </div>
  );
}

/**
 * The receipt as printed pages. Measures rows off-screen, paginates, and
 * renders every page (and the duplicate copy) at true physical size.
 */
export function ReceiptDocument({ view, renderSignature }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [metrics, setMetrics] = useState<Measured | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const measure = (): void => {
      const next = readMetrics(root, view.roll);
      setMetrics((prev) => (sameMetrics(prev, next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    root.querySelectorAll('[data-m="all"] .rcpt-page').forEach((el) => observer.observe(el));
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [view]);

  // A hidden preview (mobile "Edit" view) measures everything as 0: treat that as not measured.
  const isMeasured =
    metrics !== null && metrics.headerHeight > 0 && metrics.rowHeights.length === view.derived.lines.length;
  const slices: readonly PageSlice[] =
    isMeasured && metrics
      ? paginate(metrics)
      : [{ rowStart: 0, rowEnd: view.derived.lines.length, hasClosing: true }];

  const copies = view.draft.layout.includeDuplicate ? [view.label("original"), view.label("duplicate")] : [null];
  const pageHeightMm = view.paper.heightMm ?? Math.ceil(isMeasured && metrics ? metrics.rollHeightMm : DEFAULT_ROLL_MM);

  return (
    <div ref={rootRef} className="rcpt-document">
      <style media="print">{`@page { size: ${view.paper.widthMm}mm ${pageHeightMm}mm; margin: 0; }`}</style>
      <MeasureLayer view={view} />
      {copies.map((copyLabel) =>
        slices.map((slice, i) => (
          <PageShell key={`${copyLabel ?? "single"}-${i}`} view={view}>
            <ReceiptHeader view={view} />
            {slice.rowEnd > slice.rowStart && (
              <ItemsTable view={view} lines={view.derived.lines.slice(slice.rowStart, slice.rowEnd)} />
            )}
            {slice.hasClosing && <ClosingBlock view={view} renderSignature={renderSignature} />}
            <PageFooter
              view={view}
              pageNumber={i + 1}
              pageCount={slices.length}
              copyLabel={copyLabel}
              continues={!slice.hasClosing}
            />
          </PageShell>
        )),
      )}
    </div>
  );
}
