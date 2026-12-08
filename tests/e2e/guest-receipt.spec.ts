import { expect, test, type Page } from "@playwright/test";

async function showEditor(page: Page): Promise<void> {
  const editToggle = page.getByRole("button", { name: "Edit", exact: true });
  if (await editToggle.isVisible()) await editToggle.click();
}

async function showPreview(page: Page): Promise<void> {
  const previewToggle = page.getByRole("button", { name: "Preview", exact: true });
  if (await previewToggle.isVisible()) await previewToggle.click();
}

async function goToStep(page: Page, label: string): Promise<void> {
  // the accessible name may carry an issue badge, e.g. "Details 2 issues"
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page
    .getByRole("navigation", { name: "Receipt steps" })
    .getByRole("button", { name: new RegExp(`^${escaped}(\\s+\\d+\\s+issues?)?$`) })
    .click();
  await showEditor(page);
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(label) })).toBeVisible();
}

async function fillValidReceipt(page: Page): Promise<void> {
  await page.getByLabel("Business name").fill("Dalisay Printing Services");
  await goToStep(page, "Details");
  await page.getByLabel("Payer name").fill("Juan Dela Cruz");
  await page.getByRole("button", { name: "Use next number" }).click();
  await goToStep(page, "Items & Totals");
  await page.getByLabel("Description").first().fill("Tarpaulin printing 3x6 ft");
  await page.getByLabel("Qty").first().fill("2");
  await page.getByLabel("Unit price").first().fill("750.25");
}

/** The pages actually shown (excludes the hidden measurement layer). */
const visiblePages = (page: Page) => page.locator(".preview .rcpt-document > .rcpt-page");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Business name")).toBeVisible();
});

test("a new visitor sees what is missing before the receipt is ready", async ({ page }) => {
  await goToStep(page, "Review & Export");

  await expect(page.getByText(/things to fix before this receipt is ready/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /I have checked/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Fix in Branding" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Branding/ })).toBeVisible();
});

test("totals, amount in words and number update live in the preview", async ({ page }) => {
  await fillValidReceipt(page);
  await showPreview(page);

  const receipt = visiblePages(page).first();
  await expect(receipt).toContainText("Dalisay Printing Services");
  await expect(receipt).toContainText("₱1,500.50");
  await expect(receipt).toContainText("One Thousand Five Hundred Pesos and 50/100 Only");
  await expect(receipt).toContainText(/No\.\s*[A-Z]{2}\d{3}/);
});

test("verifying removes the DRAFT mark, and any edit brings it back", async ({ page }) => {
  await fillValidReceipt(page);
  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  await showPreview(page);
  await expect(visiblePages(page).first()).not.toContainText("DRAFT");

  await goToStep(page, "Details");
  await page.getByLabel("Payer name").fill("Juan Dela Cruz Jr.");
  await showPreview(page);
  await expect(visiblePages(page).first()).toContainText("DRAFT");
});

test("a short receipt fits on one page; many items spill onto numbered pages", async ({ page }) => {
  await fillValidReceipt(page);
  await showPreview(page);
  await expect(visiblePages(page)).toHaveCount(1);

  await showEditor(page);
  for (let i = 0; i < 40; i += 1) {
    await page.getByRole("button", { name: /Add item/ }).click();
  }
  const descriptions = page.getByLabel("Description");
  const count = await descriptions.count();
  for (let i = 1; i < count; i += 1) {
    await descriptions.nth(i).fill(`Line item number ${i} with a fairly long description that wraps`);
    await page.getByLabel("Unit price").nth(i).fill("10");
  }
  await showPreview(page);
  await expect(visiblePages(page).nth(1)).toBeVisible();
  await expect(visiblePages(page).first()).toContainText(/Page 1 of \d/);
});

test("business details survive a reload but the drawn signature does not", async ({ page }) => {
  await fillValidReceipt(page);
  await goToStep(page, "Signature");
  const pad = page.locator("canvas.sigpad");
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error("signature pad not visible");
  await page.mouse.move(box.x + 30, box.y + 110);
  await page.mouse.down();
  for (let i = 0; i <= 20; i += 1) await page.mouse.move(box.x + 30 + i * 9, box.y + 110 - Math.sin(i / 3) * 30);
  await page.mouse.up();
  await expect(page.getByRole("img", { name: /Current signature/ })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Business name")).toHaveValue("Dalisay Printing Services");
  await goToStep(page, "Signature");
  await expect(page.getByRole("img", { name: /Current signature/ })).toHaveCount(0);
});

test("the page never scrolls sideways", async ({ page }) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
