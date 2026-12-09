import { expect, type Page } from "@playwright/test";

/** On narrow screens only one pane shows; these switch it (no-ops on desktop). */
export async function showEditor(page: Page): Promise<void> {
  const editToggle = page.getByRole("button", { name: "Edit", exact: true });
  if (await editToggle.isVisible()) await editToggle.click();
}

export async function showPreview(page: Page): Promise<void> {
  const previewToggle = page.getByRole("button", { name: "Preview", exact: true });
  if (await previewToggle.isVisible()) await previewToggle.click();
}

export async function goToStep(page: Page, label: string): Promise<void> {
  // the accessible name may carry an issue badge, e.g. "Details 2 issues"
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page
    .getByRole("navigation", { name: "Receipt steps" })
    .getByRole("button", { name: new RegExp(`^${escaped}(\\s+\\d+\\s+issues?)?$`) })
    .click();
  await showEditor(page);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(escaped) })).toBeVisible();
}

export async function fillValidReceipt(page: Page): Promise<void> {
  await page.getByLabel("Business name").fill("Dalisay Printing Services");
  await goToStep(page, "Details");
  await page.getByLabel("Payer name").fill("Juan Dela Cruz");
  await page.getByRole("button", { name: "Use next number" }).click();
  await goToStep(page, "Items & Totals");
  await page.getByLabel("Description").first().fill("Tarpaulin printing 3x6 ft");
  await page.getByLabel("Qty").first().fill("2");
  await page.getByLabel("Unit price").first().fill("750.25");
}

/** Signatures are off by default: open the Signature step and turn them on. */
export async function addSignatureLine(page: Page): Promise<void> {
  await goToStep(page, "Signature");
  await page.getByLabel("Add a signature to the receipt").check();
}

export async function drawSignature(page: Page): Promise<void> {
  const pad = page.locator("canvas.sigpad");
  await pad.scrollIntoViewIfNeeded();
  // let any smooth scroll settle so the pad does not move while drawing
  await expect(async () => {
    const a = await pad.boundingBox();
    await page.waitForTimeout(100);
    const b = await pad.boundingBox();
    expect(a?.y).toBe(b?.y);
  }).toPass();
  const box = await pad.boundingBox();
  if (!box) throw new Error("signature pad not visible");
  await page.mouse.move(box.x + 30, box.y + 110);
  await page.mouse.down();
  for (let i = 0; i <= 20; i += 1) await page.mouse.move(box.x + 30 + i * 9, box.y + 110 - Math.sin(i / 3) * 30);
  await page.mouse.up();
  await expect(page.getByRole("img", { name: /Current signature/ })).toBeVisible();
}

/** The pages actually shown (excludes the hidden measurement layer). */
export const visiblePages = (page: Page) => page.locator(".preview .rcpt-document > .rcpt-page");
