"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { findIssues } from "../model/derive";
import { useReceiptStore } from "../store/use-receipt-store";
import { ComplianceNotice } from "./ComplianceNotice";
import { PreviewPane } from "./preview/PreviewPane";
import { Stepper } from "./Stepper";
import { STEPS, stepForIssue } from "./steps";
import { BrandingStep } from "./steps/BrandingStep";
import { DetailsStep } from "./steps/DetailsStep";
import { ItemsStep } from "./steps/ItemsStep";
import { ReviewStep } from "./steps/ReviewStep";
import { SignatureStep } from "./steps/SignatureStep";

type MobileView = "edit" | "preview";

/** Same breakpoint as globals.css: below it only one of editor / preview is shown. */
const SINGLE_PANE_QUERY = "(max-width: 900px)";
/** Frames to wait so a just-shown preview can measure and paginate before printing. */
const FRAMES_BEFORE_PRINT = 3;

function afterFrames(count: number, run: () => void): void {
  if (count <= 0) run();
  else requestAnimationFrame(() => afterFrames(count - 1, run));
}

/** Where returning visitors (business already set up) start. */
const DETAILS_STEP = STEPS.findIndex((step) => step.id === "details");

const prefersReducedMotion = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const subscribeHydration = (onChange: () => void): (() => void) => useReceiptStore.persist.onFinishHydration(onChange);
const isHydrated = (): boolean => useReceiptStore.persist.hasHydrated();
const isHydratedOnServer = (): boolean => false;

function useHydratedStore(): boolean {
  const hydrated = useSyncExternalStore(subscribeHydration, isHydrated, isHydratedOnServer);
  useEffect(() => {
    void useReceiptStore.persist.rehydrate();
  }, []);
  return hydrated;
}

function StepNav({ step, onGo }: { step: number; onGo: (index: number) => void }) {
  const isLast = step === STEPS.length - 1;
  return (
    <div className="stepnav">
      <button type="button" className="btn btn--ghost" disabled={step === 0} onClick={() => onGo(step - 1)}>
        ← Back
      </button>
      {!isLast && (
        <button type="button" className="btn btn--primary" onClick={() => onGo(step + 1)}>
          Next: {STEPS[step + 1].label} →
        </button>
      )}
    </div>
  );
}

export function ReceiptBuilder() {
  const hydrated = useHydratedStore();
  const draft = useReceiptStore((s) => s.draft);
  const verified = useReceiptStore((s) => s.verified);
  const [step, setStep] = useState(0);
  const [mobileView, setMobileView] = useState<MobileView>("edit");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const recordPayer = useReceiptStore((s) => s.recordPayer);
  const businessName = draft.branding.businessName.trim();

  // Once saved details are loaded, a returning visitor skips setup and starts on the receipt.
  const [hasPickedStart, setHasPickedStart] = useState(false);
  if (hydrated && !hasPickedStart) {
    setHasPickedStart(true);
    if (businessName !== "") setStep(DETAILS_STEP);
  }

  // Remember the payer whenever the receipt is printed or saved as PDF (button or Ctrl+P).
  useEffect(() => {
    window.addEventListener("beforeprint", recordPayer);
    return () => window.removeEventListener("beforeprint", recordPayer);
  }, [recordPayer]);

  const issues = useMemo(() => findIssues(draft), [draft]);
  const issueCounts = useMemo(
    () => STEPS.map((_, index) => issues.filter((issue) => stepForIssue(issue.field) === index).length),
    [issues],
  );

  function goTo(index: number): void {
    setStep(Math.max(0, Math.min(STEPS.length - 1, index)));
    setMobileView("edit");
    requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true });
      headingRef.current?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
  }

  function printReceipt(): void {
    const isPreviewHidden = window.matchMedia(SINGLE_PANE_QUERY).matches && mobileView === "edit";
    if (!isPreviewHidden) {
      window.print();
      return;
    }
    // The receipt can only be measured (and paginated) while it is displayed.
    setMobileView("preview");
    afterFrames(FRAMES_BEFORE_PRINT, () => {
      window.print();
      setMobileView("edit");
    });
  }

  const stepContent = [
    <BrandingStep key="branding" />,
    <DetailsStep key="details" />,
    <ItemsStep key="items" />,
    <SignatureStep key="signature" />,
    <ReviewStep key="review" issues={issues} onGoToStep={goTo} onPrint={printReceipt} />,
  ][step];

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="topbar__brand">
          <span className="topbar__mark" aria-hidden="true">
            ₱
          </span>
          <div>
            <h1 className="topbar__title">Receipt Generator</h1>
            <p className="topbar__sub">Free. Nothing you type leaves this browser.</p>
          </div>
        </div>
      </header>

      <Stepper current={step} issueCounts={issueCounts} onSelect={goTo} />

      <div className="workspace" data-view={mobileView} aria-busy={!hydrated}>
        <main className="editor no-print">
          <h2 ref={headingRef} tabIndex={-1} className="editor__title">
            <span className="editor__kicker">
              Step {step + 1} of {STEPS.length}
            </span>
            {STEPS[step].label}
          </h2>
          {hydrated && step !== 0 && businessName !== "" && (
            <div className="bizcard">
              <span>
                Issuing as <strong>{businessName}</strong>
              </span>
              <button type="button" className="btn btn--link" onClick={() => goTo(0)}>
                Edit business details
              </button>
            </div>
          )}
          {hydrated ? stepContent : <p className="field__hint">Loading your saved details…</p>}
          <StepNav step={step} onGo={goTo} />
        </main>
        <div className="preview-col">{hydrated && <PreviewPane showDraftMark={!verified || issues.length > 0} />}</div>
      </div>

      <div className="viewswitch no-print" role="group" aria-label="Show">
        <button type="button" aria-pressed={mobileView === "edit"} onClick={() => setMobileView("edit")}>
          Edit
        </button>
        <button type="button" aria-pressed={mobileView === "preview"} onClick={() => setMobileView("preview")}>
          Preview
        </button>
      </div>

      <ComplianceNotice />
    </div>
  );
}
