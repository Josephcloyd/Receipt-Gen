import { COMPLIANCE_NOTICE } from "../model/defaults";

export function ComplianceNotice() {
  return (
    <aside className="compliance no-print" aria-label="Compliance notice">
      <strong>Please note.</strong> {COMPLIANCE_NOTICE} All printed labels can be renamed to suit your country.
    </aside>
  );
}
