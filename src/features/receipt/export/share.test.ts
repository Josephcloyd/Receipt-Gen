// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { canShareFiles, shareOutcome } from "./share";

describe("canShareFiles", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is false when the browser has no Web Share support", () => {
    vi.stubGlobal("navigator", {});
    expect(canShareFiles()).toBe(false);
  });

  it("is true when the browser can share a PDF file", () => {
    vi.stubGlobal("navigator", { canShare: (data: ShareData) => (data.files?.[0]?.type ?? "") === "application/pdf" });
    expect(canShareFiles()).toBe(true);
  });

  it("checks images separately from PDFs", () => {
    vi.stubGlobal("navigator", { canShare: (data: ShareData) => (data.files?.[0]?.type ?? "") === "image/jpeg" });
    expect(canShareFiles("image/jpeg")).toBe(true);
    expect(canShareFiles("application/pdf")).toBe(false);
  });

  it("is false when the browser can share links but not files", () => {
    vi.stubGlobal("navigator", { canShare: (data: ShareData) => !data.files });
    expect(canShareFiles()).toBe(false);
  });

  it("is false when the check itself throws", () => {
    vi.stubGlobal("navigator", {
      canShare: () => {
        throw new TypeError("nope");
      },
    });
    expect(canShareFiles()).toBe(false);
  });
});

describe("shareOutcome", () => {
  it("treats closing the share sheet as a quiet cancel", () => {
    expect(shareOutcome(new DOMException("cancelled", "AbortError"))).toBe("cancelled");
  });

  it("asks for a second tap when the browser wants a fresh tap to share", () => {
    expect(shareOutcome(new DOMException("needs gesture", "NotAllowedError"))).toBe("tap-again");
  });

  it("reports anything else as a failure", () => {
    expect(shareOutcome(new Error("boom"))).toBe("failed");
    expect(shareOutcome("weird")).toBe("failed");
  });
});
