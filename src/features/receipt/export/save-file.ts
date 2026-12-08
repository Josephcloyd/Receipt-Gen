/** How long the download link stays valid: long enough for slow phones to start saving. */
const REVOKE_DELAY_MS = 60_000;
/** Browsers drop downloads started in the same instant; space them out a little. */
const DOWNLOAD_GAP_MS = 400;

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

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Saves several files one after another (e.g. one image per page). */
export async function saveFiles(files: readonly File[]): Promise<void> {
  for (const [i, file] of files.entries()) {
    if (i > 0) await pause(DOWNLOAD_GAP_MS);
    saveFile(file);
  }
}
