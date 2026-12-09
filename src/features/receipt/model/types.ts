import type { DiscountType, TaxMode } from "@/lib/money/totals";

import type { ImageAsset } from "@/lib/image/types";

export type { ImageAsset };

export const FONT_IDS = ["inter", "lora", "ibm-plex-sans", "courier-prime"] as const;
export type FontId = (typeof FONT_IDS)[number];

export const SCRIPT_FONT_IDS = ["dancing-script", "great-vibes", "allura", "sacramento"] as const;
export type ScriptFontId = (typeof SCRIPT_FONT_IDS)[number];

export const TEMPLATES = ["classic", "modern", "minimal"] as const;
export type Template = (typeof TEMPLATES)[number];

export const PAPER_SIZES = ["a4", "letter", "half_letter", "thermal_80"] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];

export const WATERMARKS = ["none", "logo", "paid", "partial", "copy", "duplicate"] as const;
export type Watermark = (typeof WATERMARKS)[number];

export const PAYMENT_METHODS = ["cash", "check", "gcash", "maya", "bank_transfer", "card", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type LogoPosition = "left" | "center" | "right";

export interface Branding {
  readonly businessName: string;
  readonly tagline: string;
  readonly address: string;
  readonly contact: string;
  readonly email: string;
  readonly website: string;
  readonly tin: string;
  readonly headerMode: "built" | "image";
  readonly logo: ImageAsset | null;
  readonly logoPosition: LogoPosition;
  /** Percent of the default logo box, 20..200. */
  readonly logoScale: number;
  readonly headerImage: ImageAsset | null;
  readonly accentColor: string;
  readonly font: FontId;
  readonly footerMode: "text" | "image";
  /** Light markup: **bold**, *italic*, line breaks. */
  readonly footerText: string;
  readonly footerImage: ImageAsset | null;
  readonly permitNo: string;
  readonly atpRange: string;
  readonly printerInfo: string;
  readonly terms: string;
  readonly thankYou: string;
  readonly disclaimerEnabled: boolean;
  readonly disclaimerText: string;
  readonly numberPrefix: string;
  /** Overrides for printed labels (keys from DEFAULT_LABELS). */
  readonly labels: Readonly<Partial<Record<LabelKey, string>>>;
}

export interface PaymentDetails {
  readonly bank: string;
  readonly checkNo: string;
  readonly checkDate: string;
  readonly referenceNo: string;
  readonly walletAccount: string;
  readonly cardLast4: string;
  readonly otherMethod: string;
}

export interface ReceiptDetails {
  readonly docTitle: string;
  readonly number: string;
  readonly date: string; // yyyy-mm-dd
  readonly time: string; // HH:mm or ""
  readonly payerName: string;
  readonly payerAddress: string;
  readonly payerTin: string;
  readonly currency: string;
  readonly locale: string;
  readonly paymentMethod: PaymentMethod;
  readonly paymentDetails: PaymentDetails;
  readonly purpose: string;
  readonly notes: string;
}

export interface LineItem {
  readonly id: string;
  readonly description: string;
  readonly qty: string;
  readonly unitPrice: string;
}

export interface TotalsSettings {
  readonly discountType: DiscountType;
  readonly discountValue: string;
  readonly taxMode: TaxMode;
  readonly taxRate: string;
  readonly withholdingRate: string;
}

/** Signature position relative to its signature line (mm offsets, scale 0.5..2). */
export interface Placement {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface Signatory {
  readonly roleLabel: string;
  readonly name: string;
  readonly position: string;
  readonly image: ImageAsset | null;
  readonly placement: Placement;
}

export interface Layout {
  readonly template: Template;
  readonly paperSize: PaperSize;
  readonly watermark: Watermark;
  readonly includeDuplicate: boolean;
  /** Print the signature lines. Off by default: most receipts sent by phone are not signed. */
  readonly showSignatures: boolean;
}

/**
 * One instalment of a larger amount. The receipt's own total is "this payment";
 * these fields add the amount owed and what was paid on earlier receipts.
 */
export interface PartialPayment {
  readonly enabled: boolean;
  readonly totalDue: string;
  readonly previouslyPaid: string;
  /** Number of the first receipt for this amount, printed as a reference. */
  readonly firstReceiptNo: string;
}

export interface ReceiptDraft {
  readonly branding: Branding;
  readonly details: ReceiptDetails;
  readonly items: readonly LineItem[];
  readonly totals: TotalsSettings;
  readonly partial: PartialPayment;
  readonly receivedBy: Signatory;
  readonly approvedBy: Signatory | null;
  readonly layout: Layout;
}

export const LABEL_KEYS = [
  "receiptNo",
  "date",
  "time",
  "receivedFrom",
  "address",
  "tin",
  "description",
  "qty",
  "unitPrice",
  "amount",
  "subtotal",
  "discount",
  "vatableSales",
  "vat",
  "vatExemptSales",
  "zeroRatedSales",
  "withholdingTax",
  "total",
  "totalDue",
  "previouslyPaid",
  "thisPayment",
  "balance",
  "fullyPaid",
  "firstReceipt",
  "amountInWords",
  "paymentMethod",
  "purpose",
  "notes",
  "page",
  "of",
  "original",
  "duplicate",
] as const;
export type LabelKey = (typeof LABEL_KEYS)[number];
