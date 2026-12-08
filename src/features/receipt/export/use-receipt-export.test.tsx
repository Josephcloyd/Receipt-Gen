// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReceiptStore } from "../store/use-receipt-store";
import { pagesToImages, pagesToPdf } from "./render-pdf";
import { EXPORT_TIMEOUT_MS, useReceiptExport, type ReceiptExport } from "./use-receipt-export";

// The real stage needs a browser layout engine; this one is "ready" at once, or never.
const stage = vi.hoisted(() => ({ behaviour: "ready" as "ready" | "hang" }));
vi.mock("./PdfStage", async () => {
  const React = await import("react");
  return {
    PdfStage: ({ onReady }: { onReady: (pages: HTMLElement[]) => void }) => {
      React.useEffect(() => {
        if (stage.behaviour === "ready") onReady([document.createElement("section")]);
      }, [onReady]);
      return null;
    },
  };
});
vi.mock("./render-pdf", () => ({ pagesToPdf: vi.fn(), pagesToImages: vi.fn() }));

const latest: { current: ReceiptExport | null } = { current: null };

function Harness({ showDraftMark, format = "pdf" }: { showDraftMark: boolean; format?: "pdf" | "image" }) {
  const pdf = useReceiptExport(format, showDraftMark);
  useEffect(() => {
    latest.current = pdf;
  });
  return <>{pdf.stage}</>;
}

const api = (): ReceiptExport => {
  if (!latest.current) throw new Error("harness not rendered");
  return latest.current;
};

async function requestPdf(): Promise<PromiseSettledResult<File[]>> {
  // Start inside a sync act so React renders the stage; wait in a second one.
  let request: Promise<File[]> | undefined;
  act(() => {
    request = api().getFiles();
  });
  if (!request) throw new Error("getPdf was not called");
  const started = request;
  await act(async () => {
    await started.catch(() => undefined);
  });
  const [result] = await Promise.allSettled([started]);
  return result;
}

describe("useReceiptExport", () => {
  beforeEach(() => {
    stage.behaviour = "ready";
    vi.mocked(pagesToPdf).mockReset();
    vi.mocked(pagesToImages).mockReset();
    vi.mocked(pagesToPdf).mockResolvedValue(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
    useReceiptStore.getState().updateDetails({ docTitle: "Official Receipt", number: "JA001" });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    latest.current = null;
  });

  it("makes the PDF once and reuses it until the receipt changes", async () => {
    render(<Harness showDraftMark={false} />);

    const first = await requestPdf();
    expect(first.status).toBe("fulfilled");
    const files = (first as PromiseFulfilledResult<File[]>).value;
    expect(files.map((f) => [f.name, f.type])).toEqual([["Official Receipt JA001.pdf", "application/pdf"]]);
    expect(api().readyFiles).toBe(files);

    const second = await requestPdf();
    expect((second as PromiseFulfilledResult<File[]>).value).toBe(files);
    expect(pagesToPdf).toHaveBeenCalledTimes(1);

    act(() => useReceiptStore.getState().updateDetails({ payerName: "Ana" }));
    expect(api().readyFiles).toBeNull();
  });

  it("makes one named JPEG per page when sending as images", async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" });
    vi.mocked(pagesToImages).mockResolvedValue([jpeg, jpeg]);
    render(<Harness showDraftMark={false} format="image" />);

    const result = await requestPdf();

    const files = (result as PromiseFulfilledResult<File[]>).value;
    expect(files.map((f) => [f.name, f.type])).toEqual([
      ["Official Receipt JA001 (1 of 2).jpg", "image/jpeg"],
      ["Official Receipt JA001 (2 of 2).jpg", "image/jpeg"],
    ]);
    expect(pagesToPdf).not.toHaveBeenCalled();
  });

  it("reports a failure and stops being busy", async () => {
    vi.mocked(pagesToPdf).mockRejectedValue(new Error("canvas too big"));
    render(<Harness showDraftMark={false} />);

    const result = await requestPdf();

    expect(result.status).toBe("rejected");
    expect(api().isBusy).toBe(false);
    expect(api().hasFailed).toBe(true);
  });

  it("gives up after the time limit instead of staying busy", async () => {
    vi.useFakeTimers();
    stage.behaviour = "hang";
    render(<Harness showDraftMark={false} />);

    let request: Promise<File[]> = Promise.resolve([]);
    act(() => {
      request = api().getFiles();
    });
    const settled = request.then(
      () => "resolved",
      (error: unknown) => (error as DOMException).name,
    );
    expect(api().isBusy).toBe(true);
    act(() => vi.advanceTimersByTime(EXPORT_TIMEOUT_MS));

    await expect(settled).resolves.toBe("TimeoutError");
    expect(api().isBusy).toBe(false);
    expect(api().hasFailed).toBe(true);
  });

  it("cancels a PDF in progress when the panel goes away", async () => {
    stage.behaviour = "hang";
    const { unmount } = render(<Harness showDraftMark={false} />);

    let request: Promise<File[]> = Promise.resolve([]);
    act(() => {
      request = api().getFiles();
    });
    unmount();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});
