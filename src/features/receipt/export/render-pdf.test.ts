// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PAPER, PX_PER_MM } from "../document/paper";
import { IMAGE_SCALE, TARGET_SCALE } from "./pdf-file";
import { pagesToImages, pagesToPdf } from "./render-pdf";

const calls = vi.hoisted(() => ({
  scales: [] as number[],
  pages: [] as unknown[][],
  addImage: 0,
}));

vi.mock("modern-screenshot", () => ({
  domToBlob: vi.fn(async (_node: HTMLElement, options: { scale: number; type: string }) => {
    calls.scales.push(options.scale);
    return new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: options.type });
  }),
}));

vi.mock("jspdf", () => ({
  jsPDF: class {
    constructor(options: { format: number[] }) {
      calls.pages.push(options.format);
    }
    addPage(format: number[]): void {
      calls.pages.push(format);
    }
    addImage(): void {
      calls.addImage += 1;
    }
    output(): Blob {
      return new Blob(["%PDF-1.7"], { type: "application/pdf" });
    }
  },
}));

function pageOfHeight(heightPx: number): HTMLElement {
  const el = document.createElement("section");
  Object.defineProperty(el, "offsetHeight", { value: heightPx });
  Object.defineProperty(el, "offsetWidth", { value: 300 });
  return el;
}

describe("pagesToPdf", () => {
  beforeEach(() => {
    calls.scales = [];
    calls.pages = [];
    calls.addImage = 0;
  });

  it("puts each page on its own PDF page at the paper size, at print resolution", async () => {
    const blob = await pagesToPdf([pageOfHeight(1000), pageOfHeight(1000)], PAPER.a4);

    expect(blob.type).toBe("application/pdf");
    expect(calls.pages).toEqual([
      [210, 297],
      [210, 297],
    ]);
    expect(calls.addImage).toBe(2);
    expect(calls.scales).toEqual([TARGET_SCALE, TARGET_SCALE]);
  });

  it("sizes a thermal roll page to the printed length", async () => {
    await pagesToPdf([pageOfHeight(120 * PX_PER_MM)], PAPER.thermal_80);

    expect(calls.pages).toEqual([[80, 120]]);
  });

  it("refuses to make an empty PDF", async () => {
    await expect(pagesToPdf([], PAPER.a4)).rejects.toThrow(/no receipt pages/);
  });

  it("stops between pages once cancelled", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("left the step", "AbortError"));

    await expect(pagesToPdf([pageOfHeight(1000)], PAPER.a4, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(calls.scales).toEqual([]);
  });
});

describe("pagesToImages", () => {
  beforeEach(() => {
    calls.scales = [];
  });

  it("makes one chat-sized JPEG per page", async () => {
    const images = await pagesToImages([pageOfHeight(1000), pageOfHeight(1000)], PAPER.a4);

    expect(images).toHaveLength(2);
    expect(images.every((image) => image.type === "image/jpeg")).toBe(true);
    expect(calls.scales).toEqual([IMAGE_SCALE, IMAGE_SCALE]);
  });
});
