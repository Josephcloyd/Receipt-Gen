import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addSignatureLine, drawSignature, fillValidReceipt, goToStep } from "./helpers";

async function startNextReceipt(page: Page): Promise<void> {
  await goToStep(page, "Review & Export");
  await page.getByRole("button", { name: "Start next receipt" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Start next receipt" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Business name")).toBeVisible();
});

test("a saved item can be added to the next receipt in one tap", async ({ page }) => {
  await fillValidReceipt(page);
  await page.getByRole("button", { name: "Save to my items" }).click();
  await expect(page.getByText("✓ In my items")).toBeVisible();

  await startNextReceipt(page);
  await goToStep(page, "Items & Totals");
  await expect(page.getByLabel("Description").first()).toHaveValue("");

  await page.getByRole("button", { name: /^Add Tarpaulin printing 3x6 ft/ }).click();
  await expect(page.getByLabel("Description").first()).toHaveValue("Tarpaulin printing 3x6 ft");
  await expect(page.getByLabel("Unit price").first()).toHaveValue("750.25");
  await expect(page.getByLabel("Description")).toHaveCount(1); // filled the blank row
});

test("receipt numbers are only the owner's prefix and a running count", async ({ page }) => {
  await fillValidReceipt(page);
  await goToStep(page, "Details");
  const number = page.getByLabel("Receipt no.");
  await expect(number).toHaveValue("001"); // no prefix: numbers only

  await page.getByLabel("Number prefix").fill("JA");
  await page.getByRole("button", { name: "Use next number" }).click();
  await expect(number).toHaveValue("JA002"); // nothing added between prefix and count

  await number.fill("JA105");
  await startNextReceipt(page);
  await goToStep(page, "Details");
  await expect(number).toHaveValue("JA106");
});

test("a previous payer is suggested and fills name, address and TIN", async ({ page }) => {
  await fillValidReceipt(page);
  await goToStep(page, "Details");
  await page.getByLabel("Address", { exact: true }).fill("123 Rizal St., Cebu City");
  await page.getByLabel("TIN (optional)").fill("123-456-789");
  await startNextReceipt(page);

  await goToStep(page, "Details");
  await page.getByLabel("Payer name").fill("juan");
  await page.getByRole("button", { name: /^Use Juan Dela Cruz/ }).click();
  await expect(page.getByLabel("Payer name")).toHaveValue("Juan Dela Cruz");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("123 Rizal St., Cebu City");
  await expect(page.getByLabel("TIN (optional)")).toHaveValue("123-456-789");

  await page.getByLabel("Remember payers on this device").uncheck();
  await page.getByLabel("Payer name").fill("ju");
  await expect(page.getByRole("button", { name: /^Use Juan Dela Cruz/ })).toHaveCount(0);
});

test("an opted-in signature is still there after a reload", async ({ page }) => {
  await fillValidReceipt(page);
  await addSignatureLine(page);
  await page.getByLabel("Remember my signature on this device").check();
  await drawSignature(page);

  await page.reload();
  await goToStep(page, "Signature");
  await expect(page.getByLabel("Remember my signature on this device")).toBeChecked();
  await expect(page.getByRole("img", { name: /Current signature/ })).toBeVisible();
});
