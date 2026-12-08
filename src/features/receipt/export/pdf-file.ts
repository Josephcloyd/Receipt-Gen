import { PX_PER_MM, type PaperSpec } from "../document/paper";

/** Print resolution for the page images: 300 dpi over the 96 dpi CSS reference. */
export const TARGET_SCALE = 300 / 96;
/**
 * Upper bound for one page image. Phones (iOS Safari especially) refuse or crash on bigger
 * canvases; an A4 page at 300 dpi is about 8.7 million pixels, well under this.
 */
export const MAX_CAPTURE_PIXELS = 12_000_000;
/** Chat images: about 1,600 px wide for A4, sharp in Messenger and quick to send. */
export const IMAGE_SCALE = 2;
/** JPEG quality for the page images: sharp text at a reasonable file size. */
export const JPEG_QUALITY = 0.92;

const MAX_NAME_LENGTH = 80;
// Characters Windows, macOS or Android refuse in file names, plus control characters.
const UNSAFE_NAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

/** How the receipt is sent: page images show right in a chat; a PDF suits email and printing. */
export type ExportFormat = "image" | "pdf";

/** "Official Receipt JA001": safe on every platform and recognisable in a chat. */
function baseFileName(docTitle: string, receiptNumber: string): string {
  const base = `${docTitle} ${receiptNumber}`.replace(UNSAFE_NAME_CHARS, "").replace(/\s+/g, " ").trim();
  return (base || "Receipt").slice(0, MAX_NAME_LENGTH).trim();
}

export function pdfFileName(docTitle: string, receiptNumber: string): string {
  return `${baseFileName(docTitle, receiptNumber)}.pdf`;
}

/** One PDF, or one image per page ("… (1 of 2).jpg" when there are several). */
export function exportFileNames(
  docTitle: string,
  receiptNumber: string,
  format: ExportFormat,
  pageCount: number,
): string[] {
  if (format === "pdf") return [pdfFileName(docTitle, receiptNumber)];
  const base = baseFileName(docTitle, receiptNumber);
  if (pageCount <= 1) return [`${base}.jpg`];
  return Array.from({ length: pageCount }, (_, i) => `${base} (${i + 1} of ${pageCount}).jpg`);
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

/** Image scale for one page: the target (print resolution by default), lowered only for very long pages. */
export function captureScale(widthPx: number, heightPx: number, target: number = TARGET_SCALE): number {
  const area = widthPx * heightPx;
  if (area <= 0) return target;
  const memorySafeScale = Math.sqrt(MAX_CAPTURE_PIXELS / area);
  return Math.max(1, Math.min(target, memorySafeScale));
}
