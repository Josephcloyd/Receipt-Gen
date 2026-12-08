"use client";

import { useEffect, useRef, useState } from "react";
import SignaturePad from "signature_pad";
import { Segmented } from "@/components/ui/Segmented";
import { assetFromCanvas } from "@/lib/image/browser";
import type { ImageAsset } from "@/lib/image/types";

type Props = {
  onChange: (asset: ImageAsset | null) => void;
};

const PEN_COLORS = { black: "#111111", blue: "#1a3fa8" } as const;
type PenColor = keyof typeof PEN_COLORS;
type Strokes = ReturnType<SignaturePad["toData"]>;

/** Matches the bitmap to the canvas' CSS size (and screen density), keeping the strokes. */
function fitCanvas(canvas: HTMLCanvasElement, pad: SignaturePad | null): void {
  const ratio = Math.max(window.devicePixelRatio || 1, 1);
  const width = Math.round(canvas.offsetWidth * ratio);
  const height = Math.round(canvas.offsetHeight * ratio);
  if (width === 0 || (canvas.width === width && canvas.height === height)) return;
  const strokes = pad?.toData() ?? [];
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.scale(ratio, ratio);
  if (pad) {
    pad.clear();
    pad.fromData(strokes);
  }
}

/** Mouse/touch signature pad with undo, clear and pen colour. */
export function DrawSignature({ onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const [pen, setPen] = useState<PenColor>("black");
  const [isEmpty, setIsEmpty] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    fitCanvas(canvas, null);
    const pad = new SignaturePad(canvas, { minWidth: 0.8, maxWidth: 2.8, penColor: PEN_COLORS.black });
    const publish = (): void => {
      setIsEmpty(pad.isEmpty());
      onChange(pad.isEmpty() ? null : assetFromCanvas(canvas));
    };
    // Rotating a phone or resizing the window changes the CSS size: refit so strokes stay under the pen.
    const observer = new ResizeObserver(() => fitCanvas(canvas, pad));
    observer.observe(canvas);
    pad.addEventListener("endStroke", publish);
    padRef.current = pad;
    return () => {
      observer.disconnect();
      pad.removeEventListener("endStroke", publish);
      pad.off();
      padRef.current = null;
    };
    // onChange is a stable store action; the pad is created once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function redraw(strokes: Strokes): void {
    const pad = padRef.current;
    const canvas = canvasRef.current;
    if (!pad || !canvas) return;
    pad.clear();
    pad.fromData(strokes);
    setIsEmpty(pad.isEmpty());
    onChange(pad.isEmpty() ? null : assetFromCanvas(canvas));
  }

  function changePen(color: PenColor): void {
    setPen(color);
    const pad = padRef.current;
    if (!pad) return;
    pad.penColor = PEN_COLORS[color];
    const strokes = pad.toData();
    // An empty pad must not replace a signature made with Upload or Type.
    if (strokes.length === 0) return;
    redraw(strokes.map((stroke) => ({ ...stroke, penColor: PEN_COLORS[color] })));
  }

  return (
    <div className="stack">
      <canvas ref={canvasRef} className="sigpad" aria-label="Signature drawing area. Draw with your mouse, finger or stylus." />
      <div className="sigpad__bar">
        <Segmented
          legend="Pen colour"
          isLegendHidden
          value={pen}
          options={[
            { value: "black", label: "Black" },
            { value: "blue", label: "Blue" },
          ]}
          onChange={changePen}
        />
        <div className="row">
          <button type="button" className="btn btn--ghost" disabled={isEmpty} onClick={() => redraw((padRef.current?.toData() ?? []).slice(0, -1))}>
            Undo
          </button>
          <button type="button" className="btn btn--ghost" disabled={isEmpty} onClick={() => redraw([])}>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
