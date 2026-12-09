import { expect, test } from "./fixtures";
import { addSignatureLine, drawSignature, fillValidReceipt, goToStep, showEditor, showPreview, visiblePages } from "./helpers";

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
  await expect(receipt).toContainText(/No\.\s*\d{3}/);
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
  await addSignatureLine(page);
  await drawSignature(page);

  await page.reload();
  // a returning visitor starts on Details, with their business shown
  await expect(page.getByRole("heading", { level: 2, name: /Details/ })).toBeVisible();
  await expect(page.getByText("Issuing as")).toContainText("Dalisay Printing Services");
  await goToStep(page, "Signature");
  await expect(page.getByRole("img", { name: /Current signature/ })).toHaveCount(0);
});

test("a receipt has no signature line until the owner adds one", async ({ page }) => {
  await fillValidReceipt(page);
  await showPreview(page);
  const receipt = visiblePages(page).first();
  await expect(receipt).not.toContainText("Received by");

  await showEditor(page);
  await addSignatureLine(page);
  await showPreview(page);
  await expect(receipt).toContainText("Received by");

  await showEditor(page);
  await page.getByLabel("Add a signature to the receipt").uncheck();
  await expect(page.getByRole("tab", { name: "Draw" })).toHaveCount(0);
  await showPreview(page);
  await expect(receipt).not.toContainText("Received by");
});

test("the page never scrolls sideways", async ({ page }) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
