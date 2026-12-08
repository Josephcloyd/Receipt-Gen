import { describe, expect, it } from "vitest";
import { paginate, type PageMetrics } from "./paginate";

const metrics = (rowHeights: number[], overrides: Partial<PageMetrics> = {}): PageMetrics => ({
  pageHeight: 100,
  headerHeight: 20,
  tableHeaderHeight: 5,
  pageFooterHeight: 5,
  closingHeight: 30,
  rowHeights,
  ...overrides,
});

describe("paginate", () => {
  it("fits everything on one page when it all fits", () => {
    // available for rows on a single page: 100 - 20 - 5 - 5 - 30 = 40
    expect(paginate(metrics([10, 10, 10, 10]))).toEqual([{ rowStart: 0, rowEnd: 4, hasClosing: true }]);
  });

  it("spills rows to the next page and repeats the header there", () => {
    // first page without closing: 100 - 20 - 5 - 5 = 70 -> 7 rows of 10
    const pages = paginate(metrics(Array(10).fill(10)));
    expect(pages).toEqual([
      { rowStart: 0, rowEnd: 7, hasClosing: false },
      { rowStart: 7, rowEnd: 10, hasClosing: true },
    ]);
  });

  it("moves the closing block alone to a new page when rows fill the last page", () => {
    const pages = paginate(metrics(Array(7).fill(10)));
    expect(pages).toEqual([
      { rowStart: 0, rowEnd: 7, hasClosing: false },
      { rowStart: 7, rowEnd: 7, hasClosing: true },
    ]);
  });

  it("puts an oversized row on its own page instead of looping forever", () => {
    const pages = paginate(metrics([500, 10]));
    expect(pages[0]).toEqual({ rowStart: 0, rowEnd: 1, hasClosing: false });
    expect(pages.at(-1)).toMatchObject({ rowEnd: 2, hasClosing: true });
  });

  it("handles zero rows", () => {
    expect(paginate(metrics([]))).toEqual([{ rowStart: 0, rowEnd: 0, hasClosing: true }]);
  });

  it("uses a single continuous page for infinite height (thermal)", () => {
    expect(paginate(metrics(Array(200).fill(10), { pageHeight: Number.POSITIVE_INFINITY }))).toEqual([
      { rowStart: 0, rowEnd: 200, hasClosing: true },
    ]);
  });

  it("paginates many rows across several pages, each page with at least one row", () => {
    const pages = paginate(metrics(Array(30).fill(10)));
    expect(pages.length).toBe(5);
    expect(pages.slice(0, -1).every((p) => p.rowEnd > p.rowStart)).toBe(true);
    expect(pages.at(-1)?.rowEnd).toBe(30);
  });
});
