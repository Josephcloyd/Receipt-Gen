import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { fillValidReceipt, goToStep, showEditor, showPreview } from "./helpers";

/** fillValidReceipt makes a ₱1,500.50 receipt; this marks it as one payment towards `owed`. */
async function makePartial(page: Page, owed: string, paidBefore: string): Promise<void> {
  await fillValidReceipt(page);
  await page.getByRole("checkbox", { name: /one payment towards a larger amount/ }).check();
  await page.getByLabel("Full amount owed").fill(owed);
  await page.getByLabel("Paid before this receipt").fill(paidBefore);
}

test("a part payment shows the balance still owed and a PARTIAL stamp", async ({ page }) => {
  await page.goto("/");
  await makePartial(page, "5000", "1000");

  await expect(page.locator(".sum").filter({ hasText: "Still owed" })).toContainText("₱2,499.50");

  await showPreview(page);
  const closing = page.locator(".preview .rcpt-document > .rcpt-page .rcpt-balance").first();
  await expect(closing).toContainText("Total amount due");
  await expect(closing).toContainText("₱5,000.00");
  await expect(closing).toContainText("Balance remaining");
  await expect(closing).toContainText("₱2,499.50");
  await expect(page.locator(".preview .rcpt-watermark__text").first()).toHaveText("DRAFT");
  await showEditor(page);

  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  await showPreview(page);
  await expect(page.locator(".preview .rcpt-watermark__text").first()).toHaveText("PARTIAL");
});

test("payments that add up to more than is owed are blocked", async ({ page }) => {
  await page.goto("/");
  await makePartial(page, "2000", "1000");

  await expect(page.getByText(/add up to more than the ₱2,000.00 owed. Only ₱1,000.00 is left to pay/).first()).toBeVisible();
  await goToStep(page, "Review & Export");
  await expect(page.getByRole("checkbox", { name: /I have checked/ })).toHaveCount(0);
});

test("the payment that settles the balance asks for the PAID stamp", async ({ page }) => {
  await page.goto("/");
  await makePartial(page, "2500.50", "1000");

  await expect(page.locator(".sum").filter({ hasText: "Still owed" })).toContainText("Fully paid");
  await page.getByRole("button", { name: "Use the PAID stamp" }).click();
  await expect(page.getByLabel("Stamp")).toHaveValue("paid");
});

test("the next payment, started from history, carries the balance forward", async ({ page }) => {
  await page.goto("/");
  await makePartial(page, "5000", "0");
  await goToStep(page, "Details");
  const firstNumber = await page.getByLabel("Receipt no.").inputValue();

  await page.getByRole("button", { name: "History", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Receipt history" });
  await dialog.getByRole("button", { name: "Turn on history" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();

  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  const downloadPromise = page.waitForEvent("download", { timeout: 30_000 });
  await page.getByRole("button", { name: "Download image" }).click();
  await downloadPromise;

  await page.getByRole("button", { name: "History", exact: true }).click();
  const row = dialog.getByRole("listitem").filter({ hasText: firstNumber });
  await expect(row).toContainText("₱3,499.50 still owed");
  await dialog.getByRole("button", { name: `Record the next payment after receipt ${firstNumber}` }).click();

  await expect(page.getByRole("heading", { level: 2, name: /Items & Totals/ })).toBeVisible();
  await expect(page.getByLabel("Full amount owed")).toHaveValue("5000");
  await expect(page.getByLabel("Paid before this receipt")).toHaveValue("1500.50");
  await expect(page.getByLabel("First receipt no. (optional)")).toHaveValue(firstNumber);
  await expect(page.getByLabel("Unit price").first()).toHaveValue("");
});
