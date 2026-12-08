import { describe, expect, it } from "vitest";
import { PAPER, PX_PER_MM } from "../document/paper";
import {
  IMAGE_SCALE,
  MAX_CAPTURE_PIXELS,
  TARGET_SCALE,
  captureScale,
  exportFileNames,
  pdfFileName,
  pdfPageSize,
} from "./pdf-file";

describe("pdfFileName", () => {
  it("names the file after the document title and number", () => {
    expect(pdfFileName("Official Receipt", "JA001")).toBe("Official Receipt JA001.pdf");
  });

  it("drops characters that are not allowed in file names", () => {
    expect(pdfFileName('Cash / "Receipt"', "OR:2026*01")).toBe("Cash Receipt OR202601.pdf");
  });

  it("falls back to Receipt when the title and number are empty", () => {
    expect(pdfFileName("  ", "")).toBe("Receipt.pdf");
  });

  it("keeps very long titles to a sensible length", () => {
    const name = pdfFileName("A".repeat(300), "JA001");
    expect(name.length).toBeLessThanOrEqual(84);
    expect(name.endsWith(".pdf")).toBe(true);
  });
});

describe("pdfPageSize", () => {
  it("uses the exact paper size for sheet paper", () => {
    expect(pdfPageSize(PAPER.a4, 9999)).toEqual({ widthMm: 210, heightMm: 297 });
  });

  it("uses the measured height for a thermal roll", () => {
    const heightPx = 150 * PX_PER_MM;
    expect(pdfPageSize(PAPER.thermal_80, heightPx)).toEqual({ widthMm: 80, heightMm: 150 });
  });
});

describe("captureScale", () => {
  it("captures at print resolution when the page is small enough", () => {
    expect(captureScale(210 * PX_PER_MM, 297 * PX_PER_MM)).toBe(TARGET_SCALE);
  });

  it("lowers the resolution for very long pages so phones do not run out of memory", () => {
    const width = 80 * PX_PER_MM;
    const height = 3000 * PX_PER_MM;
    const scale = captureScale(width, height);

    expect(scale).toBeLessThan(TARGET_SCALE);
    expect(width * scale * height * scale).toBeLessThanOrEqual(MAX_CAPTURE_PIXELS + 1);
  });

  it("never goes below screen resolution", () => {
    expect(captureScale(1000, 100_000)).toBe(1);
  });

  it("handles an unmeasured page", () => {
    expect(captureScale(0, 0)).toBe(TARGET_SCALE);
  });
});

describe("exportFileNames", () => {
  it("gives a PDF one file name", () => {
    expect(exportFileNames("Official Receipt", "JA001", "pdf", 3)).toEqual(["Official Receipt JA001.pdf"]);
  });

  it("gives a one-page image a plain name", () => {
    expect(exportFileNames("Official Receipt", "JA001", "image", 1)).toEqual(["Official Receipt JA001.jpg"]);
  });

  it("numbers the images of a multi-page receipt", () => {
    expect(exportFileNames("Official Receipt", "JA001", "image", 2)).toEqual([
      "Official Receipt JA001 (1 of 2).jpg",
      "Official Receipt JA001 (2 of 2).jpg",
    ]);
  });
});

describe("captureScale for chat images", () => {
  it("uses the lighter image scale when asked", () => {
    expect(captureScale(210 * PX_PER_MM, 297 * PX_PER_MM, IMAGE_SCALE)).toBe(IMAGE_SCALE);
  });
});
