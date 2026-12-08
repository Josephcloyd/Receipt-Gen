/**
 * Pure pixel operations on RGBA buffers (canvas ImageData.data layout).
 * Every function returns a new buffer; inputs are never mutated.
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Luminance cut-off at sensitivity 0 (only near-white removed) and 100 (light greys removed). */
const THRESHOLD_AT_MIN = 250;
const THRESHOLD_AT_MAX = 150;
/** Width of the soft edge below the threshold, in luminance levels. */
const FEATHER = 40;
const OPAQUE_ALPHA_CUTOFF = 8;

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Turns a light (white/paper) background transparent so a signature photo
 * sits cleanly on the receipt. sensitivity 0..100: higher removes darker paper.
 */
export function removeLightBackground(data: Uint8ClampedArray, sensitivity: number): Uint8ClampedArray<ArrayBuffer> {
  if (!(sensitivity >= 0 && sensitivity <= 100)) {
    throw new RangeError("Sensitivity must be between 0 and 100");
  }
  const threshold = THRESHOLD_AT_MIN - ((THRESHOLD_AT_MIN - THRESHOLD_AT_MAX) * sensitivity) / 100;
  const featherStart = threshold - FEATHER;
  const out = new Uint8ClampedArray(data);

  for (let i = 0; i < out.length; i += 4) {
    const lum = luminance(out[i], out[i + 1], out[i + 2]);
    let alpha = 255;
    if (lum >= threshold) {
      alpha = 0;
    } else if (lum > featherStart) {
      alpha = Math.round((255 * (threshold - lum)) / FEATHER);
    }
    out[i + 3] = Math.min(out[i + 3], alpha);
  }
  return out;
}

/** Bounding box of visible pixels, expanded by padding and clamped; null if nothing visible. */
export function findOpaqueBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  padding: number,
): Box | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > OPAQUE_ALPHA_CUTOFF) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  if (maxX < 0) {
    return null;
  }

  const x = Math.max(0, minX - padding);
  const y = Math.max(0, minY - padding);
  return {
    x,
    y,
    width: Math.min(width, maxX + padding + 1) - x,
    height: Math.min(height, maxY + padding + 1) - y,
  };
}

/** Copies a rectangular region out of an RGBA buffer of the given width. */
export function cropPixels(data: Uint8ClampedArray, sourceWidth: number, box: Box): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(box.width * box.height * 4);
  for (let row = 0; row < box.height; row += 1) {
    const start = ((box.y + row) * sourceWidth + box.x) * 4;
    out.set(data.subarray(start, start + box.width * 4), row * box.width * 4);
  }
  return out;
}

/** Scales (down only) to fit inside a box, preserving aspect ratio. */
export function fitWithin(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 0, height: 0 };
  }
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
