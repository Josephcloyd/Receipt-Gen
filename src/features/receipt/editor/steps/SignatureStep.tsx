"use client";
/* eslint-disable @next/next/no-img-element -- in-memory signature preview */

import { useState } from "react";
import { Checkbox, Field, TextField } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { Tabs } from "@/components/ui/Tabs";
import type { ImageAsset } from "@/lib/image/types";
import { clampPlacement, PLACEMENT_LIMITS } from "../../model/placement";
import type { Placement, Signatory } from "../../model/types";
import { useReceiptStore, type SignatoryRole } from "../../store/use-receipt-store";
import { DrawSignature } from "../signature/DrawSignature";
import { TypeSignature } from "../signature/TypeSignature";
import { UploadSignature } from "../signature/UploadSignature";

type Method = "upload" | "draw" | "type";

const METHODS: ReadonlyArray<{ value: Method; label: string }> = [
  { value: "draw", label: "Draw" },
  { value: "upload", label: "Upload" },
  { value: "type", label: "Type" },
];

const PLACEMENT_SLIDERS: ReadonlyArray<{ key: keyof Placement; label: string; unit: string }> = [
  { key: "x", label: "Left / right", unit: "mm" },
  { key: "y", label: "Up / down", unit: "mm" },
  { key: "scale", label: "Size", unit: "×" },
];

function PlacementControls({ placement, onChange }: { placement: Placement; onChange: (p: Placement) => void }) {
  return (
    <div className="grid3">
      {PLACEMENT_SLIDERS.map(({ key, label, unit }) => (
        <Field key={key} label={`${label} (${placement[key]}${unit})`}>
          {(control) => (
            <input
              {...control}
              type="range"
              className="range"
              min={PLACEMENT_LIMITS[key].min}
              max={PLACEMENT_LIMITS[key].max}
              step={PLACEMENT_LIMITS[key].step}
              value={placement[key]}
              onChange={(e) => onChange(clampPlacement({ ...placement, [key]: Number(e.target.value) }))}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

function SignaturePicker({ signatory, onImage }: { signatory: Signatory; onImage: (asset: ImageAsset | null) => void }) {
  const [method, setMethod] = useState<Method>("draw");
  return (
    <Tabs label="How do you want to sign?" tabs={METHODS} value={method} onChange={setMethod}>
      {method === "upload" && <UploadSignature value={signatory.image} onChange={onImage} />}
      {method === "draw" && <DrawSignature onChange={onImage} />}
      {method === "type" && (
        <TypeSignature defaultName={signatory.name} shouldApplyOnMount={signatory.image === null} onChange={onImage} />
      )}
    </Tabs>
  );
}

function SignatoryEditor({ role, signatory }: { role: SignatoryRole; signatory: Signatory }) {
  const update = useReceiptStore((s) => s.updateSignatory);
  const patch = (p: Partial<Signatory>): void => update(role, p);

  return (
    <div className="stack">
      <div className="grid3">
        <TextField label="Label" value={signatory.roleLabel} onChange={(roleLabel) => patch({ roleLabel })} maxLength={40} />
        <TextField label="Printed name" value={signatory.name} onChange={(name) => patch({ name })} maxLength={80} />
        <TextField label="Position / title" value={signatory.position} onChange={(position) => patch({ position })} maxLength={80} />
      </div>

      <SignaturePicker signatory={signatory} onImage={(image) => patch({ image })} />

      {signatory.image && (
        <div className="sigcheck">
          <div className="sigcheck__preview">
            <img src={signatory.image.dataUrl} alt={`Current signature for ${signatory.roleLabel}`} />
          </div>
          <div className="stack">
            <p className="field__hint">
              Drag the signature in the preview, or use the sliders, so it sits naturally on the line. In the preview you
              can also focus it and use the arrow keys (+ / − to resize).
            </p>
            <PlacementControls placement={signatory.placement} onChange={(placement) => patch({ placement })} />
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={() => patch({ placement: { x: 0, y: 0, scale: 1 } })}>
                Reset position
              </button>
              <button type="button" className="btn btn--ghost btn--danger" onClick={() => patch({ image: null })}>
                Remove signature
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SignatureStep() {
  const showSignatures = useReceiptStore((s) => s.draft.layout.showSignatures);
  const updateLayout = useReceiptStore((s) => s.updateLayout);

  return (
    <>
      <div className="notice notice--quiet">
        <Checkbox
          label="Add a signature to the receipt"
          hint={
            showSignatures
              ? "A signature line is printed for the person who received the payment."
              : "Off: no signature line is printed. Most receipts sent by phone do not need one."
          }
          checked={showSignatures}
          onChange={(checked) => updateLayout({ showSignatures: checked })}
        />
      </div>
      {showSignatures && <Signatories />}
    </>
  );
}

function Signatories() {
  const receivedBy = useReceiptStore((s) => s.draft.receivedBy);
  const approvedBy = useReceiptStore((s) => s.draft.approvedBy);
  const setApprovedByEnabled = useReceiptStore((s) => s.setApprovedByEnabled);
  const rememberSignature = useReceiptStore((s) => s.rememberSignature);
  const setRememberSignature = useReceiptStore((s) => s.setRememberSignature);

  return (
    <>
      <div className="notice notice--quiet">
        <Checkbox
          label="Remember my signature on this device"
          hint={
            rememberSignature
              ? "Your signature is kept only in this browser so your next receipt is already signed. It is never sent to us. Untick to delete it."
              : "Off: your signature goes onto this receipt only and is never saved, so you sign again next time. It is never sent to us either way."
          }
          checked={rememberSignature}
          onChange={setRememberSignature}
        />
      </div>
      <Section title={receivedBy.roleLabel || "Received by"} description="The person who received the payment.">
        <SignatoryEditor key="receivedBy" role="receivedBy" signatory={receivedBy} />
      </Section>
      <Section
        title="Second signatory"
        description="Optional, for example a manager who approves the receipt."
        aside={
          <Checkbox label="Add a second signature" checked={approvedBy !== null} onChange={setApprovedByEnabled} />
        }
      >
        {approvedBy ? (
          <SignatoryEditor key="approvedBy" role="approvedBy" signatory={approvedBy} />
        ) : (
          <p className="field__hint">Only one signature line will be printed.</p>
        )}
      </Section>
    </>
  );
}
