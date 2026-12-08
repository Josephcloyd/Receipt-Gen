"use client";

import { Field, SelectField, TextAreaField, TextField, Checkbox } from "@/components/ui/Field";
import { Section } from "@/components/ui/Section";
import { Segmented } from "@/components/ui/Segmented";
import { FONT_OPTIONS } from "../../document/fonts";
import { PAPER } from "../../document/paper";
import { FONT_IDS, PAPER_SIZES, type Watermark } from "../../model/types";
import { useReceiptStore } from "../../store/use-receipt-store";
import { ImageInput } from "../ImageInput";
import { FooterTextEditor } from "../FooterTextEditor";

const LOGO_KINDS = ["png", "jpeg", "svg", "webp"] as const;
const BANNER_KINDS = ["png", "jpeg", "webp"] as const;

const WATERMARK_OPTIONS: ReadonlyArray<{ value: Watermark; label: string }> = [
  { value: "none", label: "None" },
  { value: "logo", label: "Faded logo" },
  { value: "paid", label: "PAID stamp" },
  { value: "copy", label: "COPY" },
  { value: "duplicate", label: "DUPLICATE" },
];

function HeaderSection() {
  const branding = useReceiptStore((s) => s.draft.branding);
  const update = useReceiptStore((s) => s.updateBranding);

  return (
    <Section title="Header" description="Build a header from your logo and details, or upload a ready-made banner.">
      <Segmented
        legend="Header type"
        value={branding.headerMode}
        options={[
          { value: "built", label: "Logo + details" },
          { value: "image", label: "Banner image" },
        ]}
        onChange={(headerMode) => update({ headerMode })}
      />

      {branding.headerMode === "image" ? (
        <ImageInput
          label="Header banner"
          hint="PNG, JPG or WebP, up to 2 MB. Shown full width at the top."
          value={branding.headerImage}
          onChange={(headerImage) => update({ headerImage })}
          allowed={BANNER_KINDS}
          maxPx={2400}
        />
      ) : (
        <>
          <ImageInput
            label="Logo"
            hint="PNG, JPG, SVG or WebP, up to 2 MB. Large logos are scaled down automatically."
            value={branding.logo}
            onChange={(logo) => update({ logo })}
            allowed={LOGO_KINDS}
            maxPx={1200}
          />
          {branding.logo && (
            <div className="grid2">
              <Segmented
                legend="Logo position"
                value={branding.logoPosition}
                options={[
                  { value: "left", label: "Left" },
                  { value: "center", label: "Center" },
                  { value: "right", label: "Right" },
                ]}
                onChange={(logoPosition) => update({ logoPosition })}
              />
              <Field label={`Logo size (${branding.logoScale}%)`}>
                {(control) => (
                  <input
                    {...control}
                    type="range"
                    className="range"
                    min={20}
                    max={200}
                    step={5}
                    value={branding.logoScale}
                    onChange={(e) => update({ logoScale: Number(e.target.value) })}
                  />
                )}
              </Field>
            </div>
          )}
        </>
      )}

      <TextField
        label="Business name"
        isRequired
        value={branding.businessName}
        onChange={(businessName) => update({ businessName })}
        maxLength={200}
        autoComplete="organization"
      />
      {branding.headerMode === "built" && (
        <>
          <TextField label="Tagline" value={branding.tagline} onChange={(tagline) => update({ tagline })} maxLength={200} />
          <TextAreaField label="Address" rows={2} value={branding.address} onChange={(address) => update({ address })} maxLength={500} />
          <div className="grid2">
            <TextField label="Contact no." type="tel" value={branding.contact} onChange={(contact) => update({ contact })} maxLength={100} />
            <TextField label="Email" type="email" value={branding.email} onChange={(email) => update({ email })} maxLength={254} />
            <TextField label="Website" value={branding.website} onChange={(website) => update({ website })} maxLength={254} />
            <TextField label="TIN / Tax ID" value={branding.tin} onChange={(tin) => update({ tin })} maxLength={50} />
          </div>
        </>
      )}
    </Section>
  );
}

function StyleSection() {
  const branding = useReceiptStore((s) => s.draft.branding);
  const layout = useReceiptStore((s) => s.draft.layout);
  const updateBranding = useReceiptStore((s) => s.updateBranding);
  const updateLayout = useReceiptStore((s) => s.updateLayout);

  return (
    <Section title="Look & paper">
      <Segmented
        legend="Template"
        value={layout.template}
        options={[
          { value: "classic", label: "Classic" },
          { value: "modern", label: "Modern" },
          { value: "minimal", label: "Minimal" },
        ]}
        onChange={(template) => updateLayout({ template })}
      />
      <div className="grid2">
        <Field label="Accent color">
          {(control) => (
            <div className="color">
              <input
                {...control}
                type="color"
                value={branding.accentColor}
                onChange={(e) => updateBranding({ accentColor: e.target.value.toUpperCase() })}
              />
              <code>{branding.accentColor}</code>
            </div>
          )}
        </Field>
        <SelectField
          label="Font"
          value={branding.font}
          options={FONT_IDS.map((id) => ({ value: id, label: FONT_OPTIONS[id].label }))}
          onChange={(font) => updateBranding({ font })}
        />
        <SelectField
          label="Paper size"
          value={layout.paperSize}
          options={PAPER_SIZES.map((size) => ({ value: size, label: PAPER[size].label }))}
          onChange={(paperSize) => updateLayout({ paperSize })}
        />
        <SelectField
          label="Watermark"
          value={layout.watermark}
          options={WATERMARK_OPTIONS}
          onChange={(watermark) => updateLayout({ watermark })}
        />
      </div>
      <Checkbox
        label="Print Original + Duplicate copies"
        hint="Adds a second set of pages marked DUPLICATE for your records."
        checked={layout.includeDuplicate}
        onChange={(includeDuplicate) => updateLayout({ includeDuplicate })}
      />
    </Section>
  );
}

function FooterSection() {
  const b = useReceiptStore((s) => s.draft.branding);
  const update = useReceiptStore((s) => s.updateBranding);

  return (
    <Section title="Footer" description="Printed at the bottom of the last page.">
      <Segmented
        legend="Footer type"
        value={b.footerMode}
        options={[
          { value: "text", label: "Custom text" },
          { value: "image", label: "Footer image" },
        ]}
        onChange={(footerMode) => update({ footerMode })}
      />
      {b.footerMode === "image" ? (
        <ImageInput
          label="Footer image"
          hint="PNG, JPG or WebP, up to 2 MB."
          value={b.footerImage}
          onChange={(footerImage) => update({ footerImage })}
          allowed={BANNER_KINDS}
          maxPx={2400}
        />
      ) : (
        <FooterTextEditor value={b.footerText} onChange={(footerText) => update({ footerText })} />
      )}
      <TextField label="Thank-you message" value={b.thankYou} onChange={(thankYou) => update({ thankYou })} maxLength={200} />
      <div className="grid2">
        <TextField label="Permit / registration no." value={b.permitNo} onChange={(permitNo) => update({ permitNo })} maxLength={200} />
        <TextField label="ATP / serial range" value={b.atpRange} onChange={(atpRange) => update({ atpRange })} maxLength={200} />
      </div>
      <TextField label="Printer info" value={b.printerInfo} onChange={(printerInfo) => update({ printerInfo })} maxLength={300} />
      <TextAreaField label="Terms" rows={2} value={b.terms} onChange={(terms) => update({ terms })} maxLength={1000} />
      <Checkbox
        label="Show disclaimer line"
        checked={b.disclaimerEnabled}
        onChange={(disclaimerEnabled) => update({ disclaimerEnabled })}
      />
      {b.disclaimerEnabled && (
        <TextField label="Disclaimer text" value={b.disclaimerText} onChange={(disclaimerText) => update({ disclaimerText })} maxLength={300} />
      )}
    </Section>
  );
}

export function BrandingStep() {
  return (
    <>
      <HeaderSection />
      <StyleSection />
      <FooterSection />
    </>
  );
}
