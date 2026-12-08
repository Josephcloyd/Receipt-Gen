"use client";

import { useEffect, useId, useState } from "react";
import { TextField } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { renderTypedSignature } from "@/lib/image/browser";
import type { ImageAsset } from "@/lib/image/types";
import { SCRIPT_FONT_OPTIONS } from "../../document/fonts";
import { SCRIPT_FONT_IDS, type ScriptFontId } from "../../model/types";

type Props = {
  defaultName: string;
  /** Apply the typed signature straight away (only when there is no signature yet). */
  shouldApplyOnMount: boolean;
  onChange: (asset: ImageAsset | null) => void;
};

const FONT_VARS: Readonly<Record<ScriptFontId, string>> = {
  "dancing-script": "--font-dancing-script",
  "great-vibes": "--font-great-vibes",
  allura: "--font-allura",
  sacramento: "--font-sacramento",
};

const INK = { black: "#111111", blue: "#1a3fa8" } as const;

/** Name rendered in a script font, turned into an image like the other methods. */
export function TypeSignature({ defaultName, shouldApplyOnMount, onChange }: Props) {
  const [text, setText] = useState(defaultName);
  const [font, setFont] = useState<ScriptFontId>("dancing-script");
  const [ink, setInk] = useState<keyof typeof INK>("black");
  const radioName = useId();
  // Switching to this tab must not replace an uploaded or drawn signature until the user acts.
  const [isActive, setIsActive] = useState(shouldApplyOnMount);

  useEffect(() => {
    if (!isActive) return undefined;
    let isCurrent = true;
    const trimmed = text.trim();
    if (trimmed === "") {
      onChange(null);
      return undefined;
    }
    void renderTypedSignature(trimmed.slice(0, 60), FONT_VARS[font], INK[ink]).then((asset) => {
      if (isCurrent) onChange(asset);
    });
    return () => {
      isCurrent = false;
    };
    // onChange is a stable store action
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, text, font, ink]);

  return (
    <div className="stack">
      <TextField label="Type your name" value={text} onChange={(next) => {
          setIsActive(true);
          setText(next);
        }} maxLength={60} />
      <fieldset className="fontpick">
        <legend className="field__label">Style</legend>
        <div className="fontpick__grid">
          {SCRIPT_FONT_IDS.map((id) => (
            <label key={id} className="fontpick__opt">
              <input type="radio" name={radioName} value={id} checked={font === id} onChange={() => {
                  setIsActive(true);
                  setFont(id);
                }} />
              <span style={{ fontFamily: SCRIPT_FONT_OPTIONS[id].family }}>{text.trim() || "Your Name"}</span>
              <small>{SCRIPT_FONT_OPTIONS[id].label}</small>
            </label>
          ))}
        </div>
      </fieldset>
      {!isActive && (
        <button type="button" className="btn btn--secondary" onClick={() => setIsActive(true)}>
          Use typed signature
        </button>
      )}
      <Segmented
        legend="Ink"
        value={ink}
        options={[
          { value: "black", label: "Black" },
          { value: "blue", label: "Blue" },
        ]}
        onChange={(next) => {
          setIsActive(true);
          setInk(next);
        }}
      />
    </div>
  );
}
