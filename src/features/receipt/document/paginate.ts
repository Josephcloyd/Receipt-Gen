/**
 * Splits line items across pages. All heights share one unit (we measure in px
 * at 1:1 scale). Every page repeats the header and page footer; pages with rows
 * repeat the table header. The closing block (totals, signatures, footer) goes
 * on the last page, which is a page of its own if the rows leave no room.
 * pageHeight = Infinity means one continuous page (80 mm thermal paper).
 */

export interface PageMetrics {
  readonly pageHeight: number;
  readonly headerHeight: number;
  readonly tableHeaderHeight: number;
  readonly pageFooterHeight: number;
  readonly closingHeight: number;
  readonly rowHeights: readonly number[];
}

export interface PageSlice {
  /** Rows [rowStart, rowEnd) are printed on this page. */
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly hasClosing: boolean;
}

function sum(values: readonly number[], from: number, to: number): number {
  let total = 0;
  for (let i = from; i < to; i += 1) total += values[i];
  return total;
}

export function paginate(m: PageMetrics): readonly PageSlice[] {
  const rowCount = m.rowHeights.length;
  if (!Number.isFinite(m.pageHeight)) {
    return [{ rowStart: 0, rowEnd: rowCount, hasClosing: true }];
  }

  const rowSpace = m.pageHeight - m.headerHeight - m.pageFooterHeight - m.tableHeaderHeight;
  const pages: PageSlice[] = [];
  let start = 0;

  for (;;) {
    const restFitsWithClosing = sum(m.rowHeights, start, rowCount) + m.closingHeight <= rowSpace;
    if (start === rowCount || restFitsWithClosing) {
      pages.push({ rowStart: start, rowEnd: rowCount, hasClosing: true });
      return pages;
    }

    let end = start;
    let used = 0;
    while (end < rowCount && used + m.rowHeights[end] <= rowSpace) {
      used += m.rowHeights[end];
      end += 1;
    }
    if (end === start) {
      end = start + 1; // a single row taller than a page still gets printed
    }
    pages.push({ rowStart: start, rowEnd: end, hasClosing: false });
    start = end;
  }
}
