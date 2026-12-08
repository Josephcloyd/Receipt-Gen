import { PX_PER_MM } from "../document/paper";
import type { Placement } from "./types";

/** How far a signature may move from its line (mm) and how much it may grow. */
export const PLACEMENT_LIMITS = {
  x: { min: -30, max: 30, step: 0.5 },
  y: { min: -12, max: 8, step: 0.5 },
  scale: { min: 0.5, max: 2, step: 0.05 },
} as const;

const DEFAULT: Placement = { x: 0, y: 0, scale: 1 };
const SMALL_STEP_MM = 1;
const LARGE_STEP_MM = 5;

function clamp(value: number, min: number, max: number, fallback: number, decimals: number): number {
  if (!Number.isFinite(value)) return fallback;
  const factor = 10 ** decimals;
  const rounded = Math.round(Math.min(max, Math.max(min, value)) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function clampPlacement(p: Placement): Placement {
  const { x, y, scale } = PLACEMENT_LIMITS;
  return {
    x: clamp(p.x, x.min, x.max, DEFAULT.x, 1),
    y: clamp(p.y, y.min, y.max, DEFAULT.y, 1),
    scale: clamp(p.scale, scale.min, scale.max, DEFAULT.scale, 2),
  };
}

/** Moves a signature by a pointer drag measured in screen pixels on a zoomed preview. */
export function dragPlacement(start: Placement, dxPx: number, dyPx: number, previewScale: number): Placement {
  if (!(previewScale > 0)) return start;
  const pxPerMm = PX_PER_MM * previewScale;
  return clampPlacement({ ...start, x: start.x + dxPx / pxPerMm, y: start.y + dyPx / pxPerMm });
}

/** Keyboard control: arrows move, + / - resize. Returns null for other keys. */
export function nudgePlacement(p: Placement, key: string, isLargeStep: boolean): Placement | null {
  const mm = isLargeStep ? LARGE_STEP_MM : SMALL_STEP_MM;
  const { step } = PLACEMENT_LIMITS.scale;
  const moves: Readonly<Record<string, Partial<Placement>>> = {
    ArrowLeft: { x: p.x - mm },
    ArrowRight: { x: p.x + mm },
    ArrowUp: { y: p.y - mm },
    ArrowDown: { y: p.y + mm },
    "+": { scale: p.scale + step },
    "=": { scale: p.scale + step },
    "-": { scale: p.scale - step },
  };
  const patch = moves[key];
  return patch ? clampPlacement({ ...p, ...patch }) : null;
}
