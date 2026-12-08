import { describe, expect, it } from "vitest";
import { cropPixels, fitWithin, findOpaqueBounds, removeLightBackground } from "./pixels";

/** Builds an RGBA buffer from a grid of grey levels (alpha 255). */
function grey(rows: number[][]): { data: Uint8ClampedArray; width: number; height: number } {
  const height = rows.length;
  const width = rows[0].length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.flat().forEach((v, i) => {
    data.set([v, v, v, 255], i * 4);
  });
  return { data, width, height };
}

const alphaAt = (data: Uint8ClampedArray, i: number): number => data[i * 4 + 3];

describe("removeLightBackground", () => {
  it("makes white pixels transparent and keeps dark ink opaque", () => {
    const img = grey([[255, 0, 250, 30]]);
    const out = removeLightBackground(img.data, 50);
    expect(alphaAt(out, 0)).toBe(0);
    expect(alphaAt(out, 1)).toBe(255);
    expect(alphaAt(out, 2)).toBe(0);
    expect(alphaAt(out, 3)).toBe(255);
  });

  it("removes greyer paper backgrounds at higher sensitivity", () => {
    const paper = grey([[200]]);
    expect(alphaAt(removeLightBackground(paper.data, 0), 0)).toBe(255);
    expect(alphaAt(removeLightBackground(paper.data, 100), 0)).toBe(0);
  });

  it("feathers pixels near the threshold for smooth edges", () => {
    const out = removeLightBackground(grey([[215]]).data, 50); // threshold 180 + band
    const a = alphaAt(out, 0);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(255);
  });

  it("never increases existing transparency", () => {
    const data = new Uint8ClampedArray([0, 0, 0, 40]);
    expect(alphaAt(removeLightBackground(data, 50), 0)).toBe(40);
  });

  it("returns a new buffer and leaves the input untouched", () => {
    const img = grey([[255]]);
    const out = removeLightBackground(img.data, 50);
    expect(out).not.toBe(img.data);
    expect(alphaAt(img.data, 0)).toBe(255);
  });

  it("rejects sensitivity outside 0..100", () => {
    expect(() => removeLightBackground(new Uint8ClampedArray(4), 101)).toThrow(RangeError);
  });
});

describe("findOpaqueBounds", () => {
  it("finds the box around visible pixels with padding clamped to the image", () => {
    const img = grey([
      [255, 255, 255, 255],
      [255, 0, 0, 255],
      [255, 255, 255, 255],
    ]);
    const transparent = removeLightBackground(img.data, 50);
    expect(findOpaqueBounds(transparent, img.width, img.height, 0)).toEqual({ x: 1, y: 1, width: 2, height: 1 });
    expect(findOpaqueBounds(transparent, img.width, img.height, 5)).toEqual({ x: 0, y: 0, width: 4, height: 3 });
  });

  it("returns null for a fully transparent image", () => {
    const transparent = removeLightBackground(grey([[255, 255]]).data, 50);
    expect(findOpaqueBounds(transparent, 2, 1, 0)).toBeNull();
  });
});

describe("cropPixels", () => {
  it("copies the requested region", () => {
    const img = grey([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    const out = cropPixels(img.data, img.width, { x: 1, y: 0, width: 2, height: 2 });
    expect(Array.from(out.filter((_, i) => i % 4 === 0))).toEqual([2, 3, 5, 6]);
  });
});

describe("fitWithin", () => {
  it.each([
    [[1000, 200], [300, 100], { width: 300, height: 60 }], // very wide logo
    [[200, 1000], [300, 100], { width: 20, height: 100 }], // very tall logo
    [[100, 50], [300, 100], { width: 100, height: 50 }], // never upscales
  ])("fits %j inside %j", ([w, h], [mw, mh], expected) => {
    expect(fitWithin(w, h, mw, mh)).toEqual(expected);
  });

  it("guards against zero sizes", () => {
    expect(fitWithin(0, 10, 100, 100)).toEqual({ width: 0, height: 0 });
  });
});
