"use client";

import type { ImageAsset } from "./types";
import { validateImageBytes, type ImageKind } from "./file-validation";
import { cropPixels, findOpaqueBounds, fitWithin, removeLightBackground } from "./pixels";

/** SVGs without intrinsic size are rasterized at this width. */
const SVG_FALLBACK_WIDTH = 1200;

export type LoadResult = { ok: true; asset: ImageAsset; pixels: ImageData } | { ok: false; error: string };

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This image could not be opened. It may be damaged."));
    img.src = url;
  });
}

function canvasOf(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Your browser could not process this image.");
  return { canvas, ctx };
}

export function assetFromPixels(pixels: ImageData): ImageAsset {
  const { canvas, ctx } = canvasOf(pixels.width, pixels.height);
  ctx.putImageData(pixels, 0, 0);
  return { dataUrl: canvas.toDataURL("image/png"), width: pixels.width, height: pixels.height };
}

/**
 * Reads an uploaded image entirely in the browser: checks real file type and
 * size, rasterizes SVG to PNG (no scripts survive), and downsizes to maxPx.
 */
export async function loadImageFile(file: File, allowed: readonly ImageKind[], maxPx: number): Promise<LoadResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validateImageBytes(bytes, allowed);
  if (!check.ok) return check;

  const url = URL.createObjectURL(new Blob([bytes], { type: check.mime }));
  try {
    const img = await loadImage(url);
    const naturalW = img.naturalWidth || SVG_FALLBACK_WIDTH;
    const naturalH = img.naturalHeight || Math.round(SVG_FALLBACK_WIDTH / 2);
    const upscale = check.kind === "svg" ? Math.max(1, maxPx / Math.max(naturalW, naturalH)) : 1;
    const size = fitWithin(naturalW * upscale, naturalH * upscale, maxPx, maxPx);
    const { canvas, ctx } = canvasOf(size.width, size.height);
    ctx.drawImage(img, 0, 0, size.width, size.height);

    const isPhoto = check.kind === "jpeg";
    const dataUrl = isPhoto ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
    const pixels = ctx.getImageData(0, 0, size.width, size.height);
    return { ok: true, asset: { dataUrl, width: size.width, height: size.height }, pixels };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "This image could not be opened." };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Trims transparent edges; returns null when nothing visible is left. */
export function trimPixels(pixels: ImageData, padding = 4): ImageData | null {
  const box = findOpaqueBounds(pixels.data, pixels.width, pixels.height, padding);
  if (!box) return null;
  return new ImageData(cropPixels(pixels.data, pixels.width, box), box.width, box.height);
}

/** Signature photo → transparent, trimmed PNG. */
export function cleanSignature(pixels: ImageData, sensitivity: number): ImageAsset | null {
  const transparent = new ImageData(removeLightBackground(pixels.data, sensitivity), pixels.width, pixels.height);
  const trimmed = trimPixels(transparent);
  return trimmed ? assetFromPixels(trimmed) : null;
}

/** Trims a canvas drawing (signature pad) to its ink. */
export function assetFromCanvas(canvas: HTMLCanvasElement): ImageAsset | null {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  const trimmed = trimPixels(ctx.getImageData(0, 0, canvas.width, canvas.height));
  return trimmed ? assetFromPixels(trimmed) : null;
}

/** Renders a typed name in a script font as a trimmed transparent PNG. */
export async function renderTypedSignature(text: string, cssFontVar: string, color: string): Promise<ImageAsset | null> {
  const family = getComputedStyle(document.documentElement).getPropertyValue(cssFontVar).trim() || "cursive";
  const font = `96px ${family}`;
  await document.fonts.load(font, text);
  const { canvas, ctx } = canvasOf(Math.max(400, text.length * 70), 200);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, 20, 100);
  return assetFromCanvas(canvas);
}
