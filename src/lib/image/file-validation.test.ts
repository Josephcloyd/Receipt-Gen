import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, sniffImageKind, validateImageBytes } from "./file-validation";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const SVG = new TextEncoder().encode('﻿<?xml version="1.0"?>\n<!-- logo -->\n<svg xmlns="http://www.w3.org/2000/svg"></svg>');
const GIF = new TextEncoder().encode("GIF89a....");
const HTML = new TextEncoder().encode("<html><script>alert(1)</script></html>");

describe("sniffImageKind", () => {
  it.each([
    [PNG, "png"],
    [JPEG, "jpeg"],
    [WEBP, "webp"],
    [SVG, "svg"],
    [GIF, null],
    [HTML, null],
    [new Uint8Array(), null],
  ])("detects %#", (bytes, kind) => {
    expect(sniffImageKind(bytes)).toBe(kind);
  });
});

describe("validateImageBytes", () => {
  it("accepts an allowed kind within the size limit", () => {
    expect(validateImageBytes(PNG, ["png", "jpeg"])).toEqual({ ok: true, kind: "png", mime: "image/png" });
  });

  it("rejects files over 2 MB with a friendly message", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(PNG);
    const res = validateImageBytes(big, ["png"]);
    expect(res).toEqual({ ok: false, error: "This file is larger than 2 MB. Please choose a smaller image." });
  });

  it("rejects a kind that isn't allowed here (e.g. SVG for signatures)", () => {
    const res = validateImageBytes(SVG, ["png", "jpeg"]);
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toBe("Please upload a PNG or JPG image.");
  });

  it("rejects files whose content isn't an image regardless of name", () => {
    const res = validateImageBytes(HTML, ["png", "jpeg", "webp", "svg"]);
    expect(!res.ok && res.error).toBe("Please upload a PNG, JPG, WebP or SVG image.");
  });

  it("rejects empty files", () => {
    expect(validateImageBytes(new Uint8Array(), ["png"]).ok).toBe(false);
  });
});
