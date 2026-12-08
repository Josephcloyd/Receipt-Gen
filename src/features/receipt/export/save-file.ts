/** How long the download link stays valid: long enough for slow phones to start saving. */
const REVOKE_DELAY_MS = 60_000;

/** Saves a file made in this browser to the device's downloads. */
export function saveFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
