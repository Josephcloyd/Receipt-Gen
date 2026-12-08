import { PX_PER_MM, type PaperSpec } from "../document/paper";

/** Print resolution for the page images: 300 dpi over the 96 dpi CSS reference. */
export const TARGET_SCALE = 300 / 96;
/**
 * Upper bound for one page image. Phones (iOS Safari especially) refuse or crash on bigger
 * canvases; an A4 page at 300 dpi is about 8.7 million pixels, well under this.
 */
export const MAX_CAPTURE_PIXELS = 12_000_000;
/** JPEG quality for the page images: sharp text at a reasonable file size. */
export const JPEG_QUALITY = 0.92;

const MAX_NAME_LENGTH = 80;
// Characters Windows, macOS or Android refuse in file names, plus control characters.
const UNSAFE_NAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

/** "Official Receipt JA001.pdf": safe on every platform and recognisable in a chat. */
export function pdfFileName(docTitle: string, receiptNumber: string): string {
  const base = `${docTitle} ${receiptNumber}`.replace(UNSAFE_NAME_CHARS, "").replace(/\s+/g, " ").trim();
  return `${(base || "Receipt").slice(0, MAX_NAME_LENGTH).trim()}.pdf`;
}

export interface PdfPageSize {
  readonly widthMm: number;
  readonly heightMm: number;
}

/** Sheet paper keeps its exact size; a thermal roll is as long as the printed content. */
export function pdfPageSize(paper: PaperSpec, renderedHeightPx: number): PdfPageSize {
  const rollHeightMm = Math.round((renderedHeightPx / PX_PER_MM) * 10) / 10;
  return { widthMm: paper.widthMm, heightMm: paper.heightMm ?? rollHeightMm };
}

/** Image scale for one page: print resolution, lowered only for very long pages. */
export function captureScale(widthPx: number, heightPx: number): number {
  const area = widthPx * heightPx;
  if (area <= 0) return TARGET_SCALE;
  const memorySafeScale = Math.sqrt(MAX_CAPTURE_PIXELS / area);
  return Math.max(1, Math.min(TARGET_SCALE, memorySafeScale));
}
