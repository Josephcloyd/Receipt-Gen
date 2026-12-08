import { describe, expect, it } from "vitest";
import { clampPlacement, dragPlacement, nudgePlacement, PLACEMENT_LIMITS } from "./placement";

const origin = { x: 0, y: 0, scale: 1 };

describe("clampPlacement", () => {
  it("keeps values inside the limits", () => {
    expect(clampPlacement({ x: 999, y: -999, scale: 9 })).toEqual({
      x: PLACEMENT_LIMITS.x.max,
      y: PLACEMENT_LIMITS.y.min,
      scale: PLACEMENT_LIMITS.scale.max,
    });
  });

  it("rounds to tenths of a millimetre and hundredths of scale", () => {
    expect(clampPlacement({ x: 1.234, y: -2.987, scale: 1.2345 })).toEqual({ x: 1.2, y: -3, scale: 1.23 });
  });

  it("replaces non-finite numbers with the default", () => {
    expect(clampPlacement({ x: Number.NaN, y: Infinity, scale: Number.NaN })).toEqual(origin);
  });
});

describe("dragPlacement", () => {
  it("converts screen pixels to millimetres at the preview scale", () => {
    // 96 px/in → 3.7795 px/mm; at 50 % zoom a 37.795 px drag is 20 mm
    const moved = dragPlacement(origin, 37.795, -18.8975, 0.5);
    expect(moved).toEqual({ x: 20, y: -10, scale: 1 });
  });

  it("does not move when the preview scale is invalid", () => {
    expect(dragPlacement(origin, 100, 100, 0)).toEqual(origin);
  });
});

describe("nudgePlacement", () => {
  it("moves by 1 mm, or 5 mm with a large step", () => {
    expect(nudgePlacement(origin, "ArrowRight", false)).toEqual({ x: 1, y: 0, scale: 1 });
    expect(nudgePlacement(origin, "ArrowUp", true)).toEqual({ x: 0, y: -5, scale: 1 });
  });

  it("resizes with + and -", () => {
    expect(nudgePlacement(origin, "+", false)?.scale).toBe(1.05);
    expect(nudgePlacement(origin, "-", false)?.scale).toBe(0.95);
  });

  it("returns null for keys it does not handle", () => {
    expect(nudgePlacement(origin, "Enter", false)).toBeNull();
  });
});
