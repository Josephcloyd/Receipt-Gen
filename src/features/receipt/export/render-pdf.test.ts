// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PAPER, PX_PER_MM } from "../document/paper";
import { pagesToPdf } from "./render-pdf";

const calls = vi.hoisted(() => ({ captured: [] as number[], pages: [] as unknown[][], addImage: 0 }));

vi.mock("modern-screenshot", () => ({
  domToJpeg: vi.fn(async (node: HTMLElement) => {
    calls.captured.push(node.offsetHeight);
    return "data:image/jpeg;base64,AAAA";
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
    calls.captured = [];
    calls.pages = [];
    calls.addImage = 0;
  });

  it("puts each page on its own PDF page at the paper size", async () => {
    const blob = await pagesToPdf([pageOfHeight(1000), pageOfHeight(1000)], PAPER.a4);

    expect(blob.type).toBe("application/pdf");
    expect(calls.pages).toEqual([
      [210, 297],
      [210, 297],
    ]);
    expect(calls.addImage).toBe(2);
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
    expect(calls.captured).toEqual([]);
  });
});
