"use client";

import { useEffect } from "react";
import { INTRO_READY_CLASS } from "@/lib/intro-splash/intro-splash";
import { LoadingMark } from "./LoadingMark";

/**
 * GetLaunch PH intro. Hidden unless the head script in the root layout added the
 * intro-splash class to <html>; the build, hold and exit are timed in loading-mark.css.
 * The app underneath stays in the accessibility tree, so the overlay is aria-hidden.
 */
export function IntroSplash() {
  useEffect(() => document.documentElement.classList.add(INTRO_READY_CLASS), []);

  return (
    <div className="intro-splash-overlay" aria-hidden="true" data-testid="intro-splash">
      <LoadingMark title="Receipt Generator" caption="Powered by GetLaunch PH" />
    </div>
  );
}
