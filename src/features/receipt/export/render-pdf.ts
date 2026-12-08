import type { PaperSpec } from "../document/paper";
import { IMAGE_SCALE, JPEG_QUALITY, TARGET_SCALE, captureScale, pdfPageSize, type PdfPageSize } from "./pdf-file";

type CapturedPage = { readonly jpeg: Blob; readonly size: PdfPageSize };

/**
 * Photographs each rendered page as a JPEG, entirely in this browser. Every page is measured
 * first, while all of them are still on screen; the signal stops the work between pages,
 * e.g. when the person leaves the Review step. The library loads only on first use.
 */
async function capturePages(
  pages: readonly HTMLElement[],
  paper: PaperSpec,
  targetScale: number,
  signal?: AbortSignal,
): Promise<CapturedPage[]> {
  if (pages.length === 0) throw new Error("There are no receipt pages to export.");
  const plan = pages.map((page) => ({
    page,
    size: pdfPageSize(paper, page.offsetHeight),
    scale: captureScale(page.offsetWidth, page.offsetHeight, targetScale),
  }));
  const { domToBlob } = await import("modern-screenshot");

  const captured: CapturedPage[] = [];
  for (const { page, size, scale } of plan) {
    signal?.throwIfAborted();
    const jpeg = await domToBlob(page, { type: "image/jpeg", quality: JPEG_QUALITY, scale, backgroundColor: "#ffffff" });
    signal?.throwIfAborted();
    captured.push({ jpeg, size });
  }
  return captured;
}

/** One PDF with each page as an image at print resolution, on paper of the exact size. */
export async function pagesToPdf(pages: readonly HTMLElement[], paper: PaperSpec, signal?: AbortSignal): Promise<Blob> {
  const [captured, { jsPDF }] = await Promise.all([capturePages(pages, paper, TARGET_SCALE, signal), import("jspdf")]);

  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const { jpeg, size } of captured) {
    const { widthMm, heightMm } = size;
    const orientation = widthMm > heightMm ? "landscape" : "portrait";
    if (pdf === null) pdf = new jsPDF({ unit: "mm", format: [widthMm, heightMm], orientation, compress: true });
    else pdf.addPage([widthMm, heightMm], orientation);
    pdf.addImage(new Uint8Array(await jpeg.arrayBuffer()), "JPEG", 0, 0, widthMm, heightMm, undefined, "FAST");
  }

  return (pdf as InstanceType<typeof jsPDF>).output("blob");
}

/** One JPEG per page, sized for chat apps: shows right in Messenger and Viber. */
export async function pagesToImages(
  pages: readonly HTMLElement[],
  paper: PaperSpec,
  signal?: AbortSignal,
): Promise<Blob[]> {
  const captured = await capturePages(pages, paper, IMAGE_SCALE, signal);
  return captured.map(({ jpeg }) => jpeg);
}
