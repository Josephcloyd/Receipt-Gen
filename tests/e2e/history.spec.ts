import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { fillValidReceipt, goToStep, showPreview } from "./helpers";

const EXPORT_TIMEOUT_MS = 30_000;

const historyDialog = (page: Page): Locator => page.getByRole("dialog", { name: "Receipt history" });

async function openHistory(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "History", exact: true }).click();
  const dialog = historyDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

async function closeHistory(page: Page): Promise<void> {
  await historyDialog(page).getByRole("button", { name: "Close" }).click();
  await expect(historyDialog(page)).toBeHidden();
}

async function turnOnHistory(page: Page): Promise<void> {
  const dialog = await openHistory(page);
  await dialog.getByRole("button", { name: "Turn on history" }).click();
  await expect(dialog.getByText("No receipts yet.")).toBeVisible();
  await closeHistory(page);
}

/** Checks the receipt and downloads it as an image: a finished receipt. Returns its number. */
async function issueReceipt(page: Page): Promise<string> {
  await goToStep(page, "Details");
  const number = await page.getByLabel("Receipt no.").inputValue();
  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  const downloadPromise = page.waitForEvent("download", { timeout: EXPORT_TIMEOUT_MS });
  await page.getByRole("button", { name: "Download image" }).click();
  await downloadPromise;
  await expect(page.getByRole("status").filter({ hasText: "saved to your downloads" })).toBeVisible();
  return number;
}

test("history stays off until turned on, then keeps finished receipts with today's total", async ({ page }) => {
  await page.goto("/");
  const dialog = await openHistory(page);
  await expect(dialog.getByRole("button", { name: "Turn on history" })).toBeVisible();
  await closeHistory(page);

  await fillValidReceipt(page);
  await turnOnHistory(page);
  const number = await issueReceipt(page);

  await openHistory(page);
  const row = historyDialog(page).getByRole("listitem").filter({ hasText: number });
  await expect(row).toContainText("Juan Dela Cruz");
  await expect(row).toContainText("₱1,500.50");
  await expect(row.getByText("Open now")).toBeVisible();
  await expect(historyDialog(page).locator(".hist__total").first()).toContainText("₱1,500.50 (1)");
});

test("a receipt number already used cannot be issued again", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await turnOnHistory(page);
  const number = await issueReceipt(page);

  await openHistory(page);
  await historyDialog(page).getByRole("button", { name: `Duplicate receipt ${number}` }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Details/ })).toBeVisible();
  const next = await page.getByLabel("Receipt no.").inputValue();
  expect(next).not.toBe(number);

  // Typing the used number back in is caught before the receipt can be checked.
  await page.getByLabel("Receipt no.").fill(number);
  await goToStep(page, "Review & Export");
  await expect(page.getByRole("alert").filter({ hasText: `Receipt no. ${number} was already issued` })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /I have checked/ })).toHaveCount(0);

  await goToStep(page, "Details");
  await page.getByRole("button", { name: "Use next number" }).click();
  await expect(page.getByLabel("Receipt no.")).not.toHaveValue(number);
});

test("voiding keeps the number and stamps the re-opened receipt VOID", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await turnOnHistory(page);
  const number = await issueReceipt(page);

  const dialog = await openHistory(page);
  await dialog.getByRole("button", { name: `Void receipt ${number}` }).click();
  await dialog.getByLabel(`Why is receipt ${number} void?`).fill("Wrong amount");
  await dialog.getByRole("button", { name: "Void receipt", exact: true }).click();

  const row = dialog.getByRole("listitem").filter({ hasText: number });
  await expect(row.getByText("VOID", { exact: true })).toBeVisible();
  await expect(row).toContainText("Void: Wrong amount");
  await expect(dialog.locator(".hist__total").first()).toContainText("Nothing yet");

  await dialog.getByRole("button", { name: `Open receipt ${number}` }).click();
  await expect(page.getByRole("heading", { level: 2, name: /Review & Export/ })).toBeVisible();
  await showPreview(page);
  await expect(page.locator(".preview .rcpt-watermark__text--void").first()).toHaveText("VOID");
});

test("search narrows the list, and the history downloads as CSV", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await turnOnHistory(page);
  const first = await issueReceipt(page);

  await goToStep(page, "Review & Export");
  await page.getByRole("button", { name: "Start next receipt" }).click();
  await page.getByRole("button", { name: "Start next receipt" }).click();
  await goToStep(page, "Details");
  await page.getByLabel("Payer name").fill("Maria Santos");
  await goToStep(page, "Items & Totals");
  await page.getByLabel("Description").first().fill("Business cards");
  await page.getByLabel("Unit price").first().fill("300");
  const second = await issueReceipt(page);
  expect(second).not.toBe(first);

  const dialog = await openHistory(page);
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await dialog.getByLabel("Search").fill("santos");
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByRole("listitem")).toContainText(second);

  await dialog.getByLabel("Search").fill("");
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download CSV" }).click();
  const csv = await readFile(await (await downloadPromise).path(), "utf8");
  expect(csv).toContain("Receipt no.,Date,Title,Received from");
  expect(csv).toContain(`${first},`);
  expect(csv).toContain("Maria Santos");
});

async function backUp(page: Page, dialog: Locator): Promise<string> {
  const downloadPromise = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Back up" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^Receipts backup \d{4}-\d{2}-\d{2}\.json$/);
  return download.path();
}

test("a backup brings the history back after it was erased", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await turnOnHistory(page);
  const number = await issueReceipt(page);

  const dialog = await openHistory(page);
  await expect(dialog.getByText("Not backed up yet.").first()).toBeVisible();
  const file = await backUp(page, dialog);
  await expect(dialog.getByRole("status")).toContainText("Backup saved: 1 receipt.");
  await expect(dialog.getByText("Last backup: today.")).toBeVisible();

  await dialog.getByRole("button", { name: "Turn off history" }).click();
  await dialog.getByRole("button", { name: "Yes, continue" }).click();
  await dialog.getByRole("button", { name: "Turn on history" }).click();
  await expect(dialog.getByText("No receipts yet.")).toBeVisible();

  await dialog.getByLabel("Backup file to restore").setInputFiles(file);
  await expect(dialog.getByRole("status")).toContainText("Restored 1 receipt.");
  await expect(dialog.getByRole("listitem").filter({ hasText: number })).toContainText("Juan Dela Cruz");
});

test("a backup locked with a password opens only with that password", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await turnOnHistory(page);
  await issueReceipt(page);

  const dialog = await openHistory(page);
  await dialog.getByLabel("Lock the backup with a password").check();
  await dialog.getByLabel("Backup password").fill("mango 22");
  const file = await backUp(page, dialog);
  await expect(dialog.getByRole("status")).toContainText("locked with your password");
  expect(await readFile(file, "utf8")).not.toContain("Juan Dela Cruz");

  await dialog.getByLabel("Backup file to restore").setInputFiles(file);
  const unlock = dialog.getByLabel("This backup is locked. Enter its password.");
  await unlock.fill("wrong");
  await dialog.getByRole("button", { name: "Unlock and restore" }).click();
  await expect(dialog.getByRole("status")).toContainText("That password does not open this backup.");

  await unlock.fill("mango 22");
  await dialog.getByRole("button", { name: "Unlock and restore" }).click();
  await expect(dialog.getByRole("status")).toContainText("Everything in this backup is already on this device.");
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
});
