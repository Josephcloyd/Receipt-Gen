// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveFile } from "./save-file";

describe("saveFile", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("downloads the file under its own name and frees the memory afterwards", () => {
    vi.useFakeTimers();
    const createUrl = vi.fn(() => "blob:receipt");
    const revokeUrl = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    const file = new File(["%PDF"], "Official Receipt JA001.pdf", { type: "application/pdf" });

    saveFile(file);

    expect(createUrl).toHaveBeenCalledWith(file);
    expect(clicks).toHaveLength(1);
    expect(clicks[0].download).toBe("Official Receipt JA001.pdf");
    expect(clicks[0].href).toBe("blob:receipt");
    expect(document.querySelector("a[download]")).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(revokeUrl).toHaveBeenCalledWith("blob:receipt");
  });
});
