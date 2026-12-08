/**
 * Validates uploads by their actual bytes (magic numbers), not by file name or
 * the browser-reported type. Used on the client before processing and again
 * on the server before storing.
 */

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type ImageKind = "png" | "jpeg" | "webp" | "svg";

export const IMAGE_MIME: Readonly<Record<ImageKind, string>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

const KIND_LABEL: Readonly<Record<ImageKind, string>> = { png: "PNG", jpeg: "JPG", webp: "WebP", svg: "SVG" };

export type ValidationResult =
  | { readonly ok: true; readonly kind: ImageKind; readonly mime: string }
  | { readonly ok: false; readonly error: string };

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return signature.every((byte, i) => bytes[offset + i] === byte);
}

const ascii = (text: string): number[] => Array.from(text, (c) => c.charCodeAt(0));

/** Looks for an <svg root, allowing a BOM, XML declaration, doctype and comments before it. */
function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, 1024)).replace(/^﻿/, "");
  const withoutPreamble = head
    .replace(/^\s*<\?xml[^>]*\?>/i, "")
    .replace(/^(\s*<!--[\s\S]*?-->)*/, "")
    .replace(/^\s*<!DOCTYPE svg[^>]*>/i, "")
    .replace(/^(\s*<!--[\s\S]*?-->)*/, "");
  return /^\s*<svg[\s>]/i.test(withoutPreamble);
}

export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "webp";
  if (bytes.length > 0 && looksLikeSvg(bytes)) return "svg";
  return null;
}

function allowedLabel(allowed: readonly ImageKind[]): string {
  const labels = allowed.map((k) => KIND_LABEL[k]);
  return labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}`;
}

export function validateImageBytes(bytes: Uint8Array, allowed: readonly ImageKind[]): ValidationResult {
  if (bytes.length === 0) {
    return { ok: false, error: "This file is empty. Please choose another image." };
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: "This file is larger than 2 MB. Please choose a smaller image." };
  }
  const kind = sniffImageKind(bytes);
  if (kind === null || !allowed.includes(kind)) {
    return { ok: false, error: `Please upload a ${allowedLabel(allowed)} image.` };
  }
  return { ok: true, kind, mime: IMAGE_MIME[kind] };
}
