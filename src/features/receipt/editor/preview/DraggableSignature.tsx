"use client";
/* eslint-disable @next/next/no-img-element -- in-memory signature data URL */

import { useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { dragPlacement, nudgePlacement } from "../../model/placement";
import type { Placement, Signatory } from "../../model/types";
import { useReceiptStore, type SignatoryRole } from "../../store/use-receipt-store";

type Props = {
  signatory: Signatory;
  role: SignatoryRole;
  /** Current zoom of the preview, to convert screen pixels to millimetres. */
  previewScale: number;
};

type DragStart = { pointerId: number; clientX: number; clientY: number; placement: Placement };

const PRIMARY_BUTTON = 0;

/** The signature in the live preview: drag with mouse/touch, or arrows and +/- from the keyboard. */
export function DraggableSignature({ signatory, role, previewScale }: Props) {
  const update = useReceiptStore((s) => s.updateSignatory);
  const dragRef = useRef<DragStart | null>(null);
  const frameRef = useRef<number | null>(null);
  const helpId = useId();

  useEffect(
    () => () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    },
    [],
  );

  if (!signatory.image) return null;
  const { x, y, scale } = signatory.placement;
  const who = signatory.name || signatory.roleLabel;

  function handlePointerDown(event: PointerEvent<HTMLImageElement>): void {
    if (event.button !== PRIMARY_BUTTON) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      placement: signatory.placement,
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLImageElement>): void {
    const start = dragRef.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const { clientX, clientY } = event;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const placement = dragPlacement(start.placement, clientX - start.clientX, clientY - start.clientY, previewScale);
      update(role, { placement });
    });
  }

  function handlePointerEnd(event: PointerEvent<HTMLImageElement>): void {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLImageElement>): void {
    const placement = nudgePlacement(signatory.placement, event.key, event.shiftKey);
    if (!placement) return;
    event.preventDefault();
    update(role, { placement });
  }

  return (
    <>
      <img
        className="rcpt-sig__img rcpt-sig__img--editable"
        src={signatory.image.dataUrl}
        alt={`Signature of ${who}`}
        aria-roledescription="movable signature"
        aria-describedby={helpId}
        tabIndex={0}
        draggable={false}
        style={{ transform: `translate(calc(-50% + ${x}mm), ${y}mm) scale(${scale})` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onKeyDown={handleKeyDown}
      />
      <span id={helpId} className="sr-only">
        Drag to move it onto the line, or use the arrow keys to move and plus or minus to resize. Hold Shift for bigger
        steps.
      </span>
    </>
  );
}
