"use client";

import { useId, useRef } from "react";

type Props = {
  value: string;
  onChange: (value: string) => void;
};

/** Wraps the current selection in a marker; returns the new text and selection. */
export function wrapSelection(
  text: string,
  start: number,
  end: number,
  marker: string,
): { text: string; start: number; end: number } {
  const selected = text.slice(start, end) || "text";
  const next = `${text.slice(0, start)}${marker}${selected}${marker}${text.slice(end)}`;
  return { text: next, start: start + marker.length, end: start + marker.length + selected.length };
}

/** Plain textarea with Bold / Italic buttons that insert **bold** / *italic* markers. */
export function FooterTextEditor({ value, onChange }: Props) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);

  function apply(marker: string): void {
    const el = ref.current;
    if (!el) return;
    const next = wrapSelection(value, el.selectionStart, el.selectionEnd, marker);
    onChange(next.text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.start, next.end);
    });
  }

  return (
    <div className="field">
      <label htmlFor={id} className="field__label">
        Footer text
      </label>
      <div className="toolbar" role="toolbar" aria-label="Text formatting" aria-controls={id}>
        <button type="button" className="toolbar__btn" onClick={() => apply("**")} aria-label="Bold">
          <strong>B</strong>
        </button>
        <button type="button" className="toolbar__btn" onClick={() => apply("*")} aria-label="Italic">
          <em>I</em>
        </button>
      </div>
      <textarea
        id={id}
        ref={ref}
        className="input input--area"
        rows={3}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "i")) {
            e.preventDefault();
            apply(e.key === "b" ? "**" : "*");
          }
        }}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="field__hint">
        Select text and press B or I (Ctrl+B / Ctrl+I). Line breaks are kept.
      </p>
    </div>
  );
}
