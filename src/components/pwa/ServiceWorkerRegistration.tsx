"use client";

import { useEffect } from "react";

/** Gives the browser a quiet moment before downloading anything extra. */
const IDLE_FALLBACK_MS = 2000;

function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(() => resolve());
    else setTimeout(resolve, IDLE_FALLBACK_MS);
  });
}

/**
 * Installs the service worker so the app opens with no internet, then (once the phone is
 * idle) fetches the PDF and image tools so exporting works offline too. Only in production
 * builds: a worker in development would keep serving old files.
 */
async function registerForOffline(): Promise<void> {
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  await navigator.serviceWorker.ready;
  await whenIdle();
  await Promise.all([import("modern-screenshot"), import("jspdf")]);
  const urls = performance.getEntriesByType("resource").map((entry) => entry.name);
  (registration.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "warm", urls });
}

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Offline support is an extra: if it can't be set up, the app still works online as before.
    registerForOffline().catch(() => undefined);
  }, []);
  return null;
}
