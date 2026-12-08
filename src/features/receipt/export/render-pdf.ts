import type { PaperSpec } from "../document/paper";
import { JPEG_QUALITY, captureScale, pdfPageSize } from "./pdf-file";

/**
 * Turns rendered receipt pages into one PDF, entirely in this browser: each page becomes a
 * high-resolution image on a PDF page of the exact paper size. Nothing is uploaded.
 * Both libraries load only when someone exports, so they never slow down the editor.
 * The signal stops the work between pages, e.g. when the person leaves the Review step.
 */
export async function pagesToPdf(pages: readonly HTMLElement[], paper: PaperSpec, signal?: AbortSignal): Promise<Blob> {
  if (pages.length === 0) throw new Error("There are no receipt pages to export.");
  // Measure every page now, while all of them are still on screen, before anything waits.
  const plan = pages.map((page) => ({
    page,
    size: pdfPageSize(paper, page.offsetHeight),
    scale: captureScale(page.offsetWidth, page.offsetHeight),
  }));
  const [{ domToJpeg }, { jsPDF }] = await Promise.all([import("modern-screenshot"), import("jspdf")]);

  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const { page, size, scale } of plan) {
    signal?.throwIfAborted();
    const image = await domToJpeg(page, { scale, quality: JPEG_QUALITY, backgroundColor: "#ffffff" });
    signal?.throwIfAborted();

    const { widthMm, heightMm } = size;
    const orientation = widthMm > heightMm ? "landscape" : "portrait";
    if (pdf === null) pdf = new jsPDF({ unit: "mm", format: [widthMm, heightMm], orientation, compress: true });
    else pdf.addPage([widthMm, heightMm], orientation);
    pdf.addImage(image, "JPEG", 0, 0, widthMm, heightMm, undefined, "FAST");
  }

  return (pdf as InstanceType<typeof jsPDF>).output("blob");
}
