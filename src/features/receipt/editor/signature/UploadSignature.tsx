"use client";

import { useEffect, useState } from "react";
import { Field } from "@/components/ui/Field";
import { cleanSignature } from "@/lib/image/browser";
import type { ImageAsset } from "@/lib/image/types";
import { ImageInput } from "../ImageInput";

type Props = {
  value: ImageAsset | null;
  onChange: (asset: ImageAsset | null) => void;
};

const DEFAULT_SENSITIVITY = 50;
const RECOMPUTE_DELAY_MS = 120;

/** Photo/scan of a signature → background removed, trimmed, transparent PNG. */
export function UploadSignature({ value, onChange }: Props) {
  const [original, setOriginal] = useState<ImageData | null>(null);
  const [sensitivity, setSensitivity] = useState(DEFAULT_SENSITIVITY);
  const [error, setError] = useState<string | null>(null);
  const [lastValue, setLastValue] = useState(value);

  // Signature removed elsewhere (e.g. "Remove signature"): forget the photo so the slider cannot bring it back.
  if (value !== lastValue) {
    setLastValue(value);
    if (value === null) setOriginal(null);
  }

  useEffect(() => {
    if (!original) return undefined;
    const timer = window.setTimeout(() => {
      const cleaned = cleanSignature(original, sensitivity);
      if (!cleaned) {
        // keep the last good signature on the receipt rather than blanking it
        setError("Nothing was left after removing the background. Lower the sensitivity.");
        return;
      }
      setError(null);
      onChange(cleaned);
    }, RECOMPUTE_DELAY_MS);
    return () => window.clearTimeout(timer);
    // onChange is a store action and stable; re-run only when inputs change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original, sensitivity]);

  return (
    <div className="stack">
      <ImageInput
        label="Signature photo or scan"
        hint="PNG or JPG, up to 2 MB. Sign on white paper; the background is removed automatically."
        value={value}
        allowed={["png", "jpeg"]}
        maxPx={1600}
        onLoaded={(result) => setOriginal(result.pixels)}
        onChange={(asset) => {
          if (asset === null) setOriginal(null);
          onChange(asset);
        }}
      />
      {original && (
        <Field label={`Background removal sensitivity (${sensitivity})`} hint="Raise it if paper shows; lower it if strokes disappear.">
          {(control) => (
            <input
              {...control}
              type="range"
              className="range"
              min={0}
              max={100}
              value={sensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
            />
          )}
        </Field>
      )}
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
