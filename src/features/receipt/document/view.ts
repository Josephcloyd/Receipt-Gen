import { labelFor } from "../model/defaults";
import { deriveReceipt, type DerivedReceipt } from "../model/derive";
import type { LabelKey, ReceiptDraft } from "../model/types";
import { FONT_OPTIONS } from "./fonts";
import { PAPER, isThermal, type PaperSpec } from "./paper";

/** Everything the document components need, computed once per render. */
export interface ReceiptView {
  readonly draft: ReceiptDraft;
  readonly derived: DerivedReceipt;
  readonly paper: PaperSpec;
  readonly roll: boolean;
  /** Show a DRAFT watermark (receipt not yet verified). */
  readonly draftMark: boolean;
  /** Show a VOID stamp (a voided receipt opened from history). Wins over every other mark. */
  readonly voidMark: boolean;
  readonly label: (key: LabelKey) => string;
  readonly cssVars: Readonly<Record<string, string>>;
}

export function buildView(draft: ReceiptDraft, draftMark: boolean, voidMark = false): ReceiptView {
  const paper = PAPER[draft.layout.paperSize];
  return {
    draft,
    derived: deriveReceipt(draft),
    paper,
    roll: isThermal(draft.layout.paperSize),
    draftMark,
    voidMark,
    label: (key) => labelFor(draft.branding, key),
    cssVars: {
      "--accent": draft.branding.accentColor,
      "--rcpt-font": FONT_OPTIONS[draft.branding.font].stack,
      "--rcpt-fs": `${paper.fontPt}pt`,
      "--page-w": `${paper.widthMm}mm`,
      "--page-h": paper.heightMm === null ? "auto" : `${paper.heightMm}mm`,
      "--page-m": `${paper.marginMm}mm`,
    },
  };
}
