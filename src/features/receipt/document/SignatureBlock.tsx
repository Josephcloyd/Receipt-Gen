/* eslint-disable @next/next/no-img-element -- signatures are in-memory data URLs */
import type { Signatory } from "../model/types";

interface SignatureBlockProps {
  readonly signatory: Signatory;
  /** Optional renderer for an interactive (draggable) signature in the editor. */
  readonly renderImage?: (signatory: Signatory) => React.ReactNode;
}

export function SignatureImage({ signatory }: { signatory: Signatory }) {
  if (!signatory.image) return null;
  const { x, y, scale } = signatory.placement;
  return (
    <img
      className="rcpt-sig__img"
      src={signatory.image.dataUrl}
      alt={`Signature of ${signatory.name || signatory.roleLabel}`}
      style={{ transform: `translate(calc(-50% + ${x}mm), ${y}mm) scale(${scale})` }}
    />
  );
}

/** Signature line with the image sitting naturally over it. */
export function SignatureBlock({ signatory, renderImage }: SignatureBlockProps) {
  return (
    <div className="rcpt-sig">
      <div className="rcpt-sig__area">
        {renderImage ? renderImage(signatory) : <SignatureImage signatory={signatory} />}
      </div>
      <div className="rcpt-sig__line">
        <div className="rcpt-sig__name">{signatory.name || " "}</div>
        {signatory.position && <div className="rcpt-sig__role">{signatory.position}</div>}
        <div className="rcpt-sig__role">{signatory.roleLabel}</div>
      </div>
    </div>
  );
}
