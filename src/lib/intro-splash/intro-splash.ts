/** Class the head script puts on <html> when the GetLaunch PH intro should play. */
export const INTRO_SPLASH_CLASS = "intro-splash";
/**
 * Added once the page has hydrated. Until then only the orbit and halo move (they run on
 * the GPU), so hydration work can't make the logo build stutter.
 */
export const INTRO_READY_CLASS = "intro-ready";
/** sessionStorage flag: the intro plays once per browser session. */
export const INTRO_SESSION_KEY = "rg-intro";
/** Starts the logo anyway if hydration is slow or the app's JavaScript fails. */
export const INTRO_READY_FALLBACK_MS = 2500;

/**
 * Runs in <head> before first paint, so a returning visitor in the same session never sees
 * a flash of the splash. Home page only, never with reduced motion, and any storage error
 * (private mode, disabled storage) simply skips the intro.
 */
export const INTRO_SPLASH_SCRIPT = `try{if(location.pathname==="/"&&!sessionStorage.getItem("${INTRO_SESSION_KEY}")&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var h=document.documentElement;h.classList.add("${INTRO_SPLASH_CLASS}");sessionStorage.setItem("${INTRO_SESSION_KEY}","1");setTimeout(function(){h.classList.add("${INTRO_READY_CLASS}")},${INTRO_READY_FALLBACK_MS})}}catch(e){}`;
