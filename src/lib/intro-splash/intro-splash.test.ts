// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INTRO_READY_CLASS,
  INTRO_READY_FALLBACK_MS,
  INTRO_SESSION_KEY,
  INTRO_SPLASH_CLASS,
  INTRO_SPLASH_SCRIPT,
} from "./intro-splash";

function stubReducedMotion(isReduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: isReduced && query.includes("reduce") }));
}

function runHeadScript() {
  new Function(INTRO_SPLASH_SCRIPT)();
}

const html = () => document.documentElement.classList;

describe("intro splash head script", () => {
  beforeEach(() => {
    sessionStorage.clear();
    html().remove(INTRO_SPLASH_CLASS, INTRO_READY_CLASS);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the intro on the first visit of a session and remembers it", () => {
    stubReducedMotion(false);

    runHeadScript();

    expect(html().contains(INTRO_SPLASH_CLASS)).toBe(true);
    expect(sessionStorage.getItem(INTRO_SESSION_KEY)).toBe("1");
  });

  it("does not replay the intro later in the same session", () => {
    stubReducedMotion(false);
    sessionStorage.setItem(INTRO_SESSION_KEY, "1");

    runHeadScript();

    expect(html().contains(INTRO_SPLASH_CLASS)).toBe(false);
  });

  it("skips the intro for people who prefer reduced motion", () => {
    stubReducedMotion(true);

    runHeadScript();

    expect(html().contains(INTRO_SPLASH_CLASS)).toBe(false);
    expect(sessionStorage.getItem(INTRO_SESSION_KEY)).toBeNull();
  });

  it("starts the logo after the fallback delay even if the app never hydrates", () => {
    stubReducedMotion(false);

    runHeadScript();
    expect(html().contains(INTRO_READY_CLASS)).toBe(false);
    vi.advanceTimersByTime(INTRO_READY_FALLBACK_MS);

    expect(html().contains(INTRO_READY_CLASS)).toBe(true);
  });

  it("skips the intro quietly when storage is unavailable", () => {
    stubReducedMotion(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });

    expect(runHeadScript).not.toThrow();
    expect(html().contains(INTRO_SPLASH_CLASS)).toBe(false);
  });
});
