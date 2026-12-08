import type { FontId, ScriptFontId } from "../model/types";

export const FONT_OPTIONS: Readonly<Record<FontId, { label: string; stack: string }>> = {
  inter: { label: "Inter (modern sans)", stack: "var(--font-inter), Arial, sans-serif" },
  lora: { label: "Lora (classic serif)", stack: "var(--font-lora), Georgia, serif" },
  "ibm-plex-sans": { label: "IBM Plex Sans (business)", stack: "var(--font-plex-sans), Arial, sans-serif" },
  "courier-prime": { label: "Courier Prime (typewriter)", stack: "var(--font-courier-prime), 'Courier New', monospace" },
};

export const SCRIPT_FONT_OPTIONS: Readonly<Record<ScriptFontId, { label: string; family: string }>> = {
  "dancing-script": { label: "Dancing Script", family: "var(--font-dancing-script), cursive" },
  "great-vibes": { label: "Great Vibes", family: "var(--font-great-vibes), cursive" },
  allura: { label: "Allura", family: "var(--font-allura), cursive" },
  sacramento: { label: "Sacramento", family: "var(--font-sacramento), cursive" },
};
