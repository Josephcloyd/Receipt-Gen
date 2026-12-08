let fallbackCounter = 0;

/**
 * Random id for list keys. `crypto.randomUUID` only exists on secure origins
 * (https / localhost), so a LAN dev URL falls back to a time-based id.
 */
export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  fallbackCounter += 1;
  return `id-${Date.now().toString(36)}-${fallbackCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
