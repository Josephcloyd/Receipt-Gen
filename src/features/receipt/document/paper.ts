import type { PaperSize } from "../model/types";

export interface PaperSpec {
  readonly label: string;
  readonly widthMm: number;
  /** null = continuous roll (height follows content). */
  readonly heightMm: number | null;
  readonly marginMm: number;
  readonly fontPt: number;
}

export const PAPER: Readonly<Record<PaperSize, PaperSpec>> = {
  a4: { label: "A4 (210 × 297 mm)", widthMm: 210, heightMm: 297, marginMm: 12, fontPt: 10 },
  letter: { label: "Letter (8.5 × 11 in)", widthMm: 215.9, heightMm: 279.4, marginMm: 12.7, fontPt: 10 },
  half_letter: { label: "Half Letter (5.5 × 8.5 in)", widthMm: 139.7, heightMm: 215.9, marginMm: 8, fontPt: 8.5 },
  thermal_80: { label: "80 mm thermal roll", widthMm: 80, heightMm: null, marginMm: 3, fontPt: 8 },
};

/** CSS px per mm at the CSS reference resolution (96 px per inch). */
export const PX_PER_MM = 96 / 25.4;

export const isThermal = (size: PaperSize): boolean => PAPER[size].heightMm === null;
