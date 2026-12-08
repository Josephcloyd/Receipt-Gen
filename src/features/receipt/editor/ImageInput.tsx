"use client";
/* eslint-disable @next/next/no-img-element -- previews of local data URLs */

import { useId, useState } from "react";
import { loadImageFile, type LoadResult } from "@/lib/image/browser";
import type { ImageKind } from "@/lib/image/file-validation";
import type { ImageAsset } from "@/lib/image/types";

type ImageInputProps = {
  label: string;
  hint: string;
  value: ImageAsset | null;
  onChange: (asset: ImageAsset | null) => void;
  allowed: readonly ImageKind[];
  maxPx: number;
  /** Optional hook to get raw pixels (signature background removal). */
  onLoaded?: (result: Extract<LoadResult, { ok: true }>) => void;
  isRemovable?: boolean;
};

const ACCEPT: Readonly<Record<ImageKind, string>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

export function ImageInput({ label, hint, value, onChange, allowed, maxPx, onLoaded, isRemovable = true }: ImageInputProps) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function handleFile(file: File | undefined): Promise<void> {
    if (!file) return;
    setIsBusy(true);
    setError(null);
    try {
      const result = await loadImageFile(file, allowed, maxPx);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (onLoaded) onLoaded(result);
      else onChange(result.asset);
    } catch {
      setError("Something went wrong while reading this image. Please try another file.");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="imgin">
      <span className="field__label" id={`${id}-label`}>
        {label}
      </span>
      <div className="imgin__row">
        <div className="imgin__thumb" aria-hidden={!value}>
          {value ? <img src={value.dataUrl} alt={`${label} preview`} /> : <span>No image</span>}
        </div>
        <div className="imgin__actions">
          <label htmlFor={id} className="btn btn--secondary" aria-busy={isBusy}>
            {isBusy ? "Reading…" : value ? "Replace" : "Upload"}
          </label>
          <input
            id={id}
            type="file"
            className="sr-only"
            accept={allowed.map((k) => ACCEPT[k]).join(",")}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-hint`}
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          {value && isRemovable && (
            <button type="button" className="btn btn--ghost" onClick={() => onChange(null)}>
              Remove
            </button>
          )}
        </div>
      </div>
      <p id={`${id}-hint`} className="field__hint">
        {hint}
      </p>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
