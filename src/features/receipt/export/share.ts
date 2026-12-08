/** True when this browser can hand a PDF file to the phone's share sheet. */
export function canShareFiles(): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    const probe = new File([""], "receipt.pdf", { type: "application/pdf" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

/**
 * What a failed navigator.share() means for the person tapping:
 * - cancelled: they closed the share sheet, so say nothing
 * - tap-again: making the PDF took long enough that the browser wants a fresh tap
 * - failed: anything else
 */
export type ShareOutcome = "cancelled" | "tap-again" | "failed";

export function shareOutcome(error: unknown): ShareOutcome {
  if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
  if (error instanceof DOMException && error.name === "NotAllowedError") return "tap-again";
  return "failed";
}
