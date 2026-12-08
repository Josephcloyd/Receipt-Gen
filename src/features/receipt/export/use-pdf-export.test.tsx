// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useReceiptStore } from "../store/use-receipt-store";
import { pagesToPdf } from "./render-pdf";
import { EXPORT_TIMEOUT_MS, usePdfExport, type PdfExport } from "./use-pdf-export";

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
vi.mock("./render-pdf", () => ({ pagesToPdf: vi.fn() }));

const latest: { current: PdfExport | null } = { current: null };

function Harness({ showDraftMark }: { showDraftMark: boolean }) {
  const pdf = usePdfExport(showDraftMark);
  useEffect(() => {
    latest.current = pdf;
  });
  return <>{pdf.stage}</>;
}

const api = (): PdfExport => {
  if (!latest.current) throw new Error("harness not rendered");
  return latest.current;
};

async function requestPdf(): Promise<PromiseSettledResult<File>> {
  // Start inside a sync act so React renders the stage; wait in a second one.
  let request: Promise<File> | undefined;
  act(() => {
    request = api().getPdf();
  });
  if (!request) throw new Error("getPdf was not called");
  const started = request;
  await act(async () => {
    await started.catch(() => undefined);
  });
  const [result] = await Promise.allSettled([started]);
  return result;
}

describe("usePdfExport", () => {
  beforeEach(() => {
    stage.behaviour = "ready";
    vi.mocked(pagesToPdf).mockReset();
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
    const file = (first as PromiseFulfilledResult<File>).value;
    expect(file.name).toBe("Official Receipt JA001.pdf");
    expect(file.type).toBe("application/pdf");
    expect(api().readyFile).toBe(file);

    const second = await requestPdf();
    expect((second as PromiseFulfilledResult<File>).value).toBe(file);
    expect(pagesToPdf).toHaveBeenCalledTimes(1);

    act(() => useReceiptStore.getState().updateDetails({ payerName: "Ana" }));
    expect(api().readyFile).toBeNull();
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

    let request: Promise<File> = Promise.resolve(new File([], "x"));
    act(() => {
      request = api().getPdf();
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

    let request: Promise<File> = Promise.resolve(new File([], "x"));
    act(() => {
      request = api().getPdf();
    });
    unmount();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});
