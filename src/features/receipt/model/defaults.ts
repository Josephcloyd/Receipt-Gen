import { NO_PARTIAL_PAYMENT } from "./balance";
import type {
  Branding,
  LabelKey,
  LineItem,
  PaymentDetails,
  PaymentMethod,
  ReceiptDraft,
  Signatory,
  Watermark,
} from "./types";

export const DEFAULT_LABELS: Readonly<Record<LabelKey, string>> = {
  receiptNo: "No.",
  date: "Date",
  time: "Time",
  receivedFrom: "Received from",
  address: "Address",
  tin: "TIN",
  description: "Description",
  qty: "Qty",
  unitPrice: "Unit Price",
  amount: "Amount",
  subtotal: "Subtotal",
  discount: "Discount",
  vatableSales: "VATable Sales",
  vat: "VAT",
  vatExemptSales: "VAT-Exempt Sales",
  zeroRatedSales: "Zero-Rated Sales",
  withholdingTax: "Less: Withholding Tax",
  total: "Total Amount",
  totalDue: "Total amount due",
  previouslyPaid: "Paid before",
  thisPayment: "This payment",
  balance: "Balance remaining",
  fullyPaid: "Fully paid",
  firstReceipt: "First receipt no.",
  amountInWords: "Amount in words",
  paymentMethod: "Payment",
  purpose: "In payment of",
  notes: "Notes",
  page: "Page",
  of: "of",
  original: "ORIGINAL",
  duplicate: "DUPLICATE",
};

export const DOC_TITLE_PRESETS = [
  "Official Receipt",
  "Acknowledgment Receipt",
  "Collection Receipt",
  "Cash Receipt",
  "Invoice",
] as const;

export const PAYMENT_METHOD_LABELS: Readonly<Record<PaymentMethod, string>> = {
  cash: "Cash",
  check: "Check",
  gcash: "GCash",
  maya: "Maya",
  bank_transfer: "Bank Transfer",
  card: "Card",
  other: "Other",
};

export const WATERMARK_OPTIONS: ReadonlyArray<{ value: Watermark; label: string }> = [
  { value: "none", label: "None" },
  { value: "logo", label: "Faded logo" },
  { value: "paid", label: "PAID stamp" },
  { value: "partial", label: "PARTIAL stamp" },
  { value: "copy", label: "COPY" },
  { value: "duplicate", label: "DUPLICATE" },
];

export const DEFAULT_DISCLAIMER = "This document is not valid for claim of input tax.";

export const COMPLIANCE_NOTICE =
  "This tool generates receipts for record-keeping and proof of payment. Tax-authority-registered " +
  "invoices/receipts may require registration or permits (in the Philippines, the BIR Invoice is the " +
  "primary sales document). You are responsible for compliance in your jurisdiction.";

export const EMPTY_PAYMENT_DETAILS: PaymentDetails = {
  bank: "",
  checkNo: "",
  checkDate: "",
  referenceNo: "",
  walletAccount: "",
  cardLast4: "",
  otherMethod: "",
};

export const DEFAULT_BRANDING: Branding = {
  businessName: "",
  tagline: "",
  address: "",
  contact: "",
  email: "",
  website: "",
  tin: "",
  headerMode: "built",
  logo: null,
  logoPosition: "left",
  logoScale: 100,
  headerImage: null,
  accentColor: "#1F4E79",
  font: "inter",
  footerMode: "text",
  footerText: "",
  footerImage: null,
  permitNo: "",
  atpRange: "",
  printerInfo: "",
  terms: "",
  thankYou: "Thank you for your business!",
  disclaimerEnabled: false,
  disclaimerText: DEFAULT_DISCLAIMER,
  numberPrefix: "",
  labels: {},
};

export const DEFAULT_SIGNATORY: Signatory = {
  roleLabel: "Received by",
  name: "",
  position: "",
  image: null,
  placement: { x: 0, y: 0, scale: 1 },
};

export function newLineItem(id: string): LineItem {
  return { id, description: "", qty: "1", unitPrice: "" };
}

/** Today's date as yyyy-mm-dd in the visitor's local time zone. */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function createDefaultDraft(idFactory: () => string, now: Date = new Date()): ReceiptDraft {
  return {
    branding: DEFAULT_BRANDING,
    details: {
      docTitle: DOC_TITLE_PRESETS[0],
      number: "",
      date: todayIso(now),
      time: "",
      payerName: "",
      payerAddress: "",
      payerTin: "",
      currency: "PHP",
      locale: "en-PH",
      paymentMethod: "cash",
      paymentDetails: EMPTY_PAYMENT_DETAILS,
      purpose: "",
      notes: "",
    },
    items: [newLineItem(idFactory())],
    totals: { discountType: "fixed", discountValue: "0", taxMode: "none", taxRate: "12", withholdingRate: "0" },
    partial: NO_PARTIAL_PAYMENT,
    receivedBy: DEFAULT_SIGNATORY,
    approvedBy: null,
    layout: { template: "classic", paperSize: "a4", watermark: "none", includeDuplicate: false, showSignatures: false },
  };
}

export function labelFor(branding: Branding, key: LabelKey): string {
  const custom = branding.labels[key];
  return custom !== undefined && custom.trim() !== "" ? custom : DEFAULT_LABELS[key];
}
