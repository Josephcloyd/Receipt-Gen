import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { drawSignature, fillValidReceipt, goToStep } from "./helpers";

const PDF_TIMEOUT_MS = 30_000;

async function verifyReceipt(page: Page): Promise<void> {
  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
}

async function downloadPdf(page: Page): Promise<{ name: string; bytes: Buffer }> {
  const downloadPromise = page.waitForEvent("download", { timeout: PDF_TIMEOUT_MS });
  await page.getByRole("button", { name: "Download PDF" }).click();
  const download = await downloadPromise;
  const path = await download.path();
  return { name: download.suggestedFilename(), bytes: await readFile(path) };
}

const pageCount = (pdf: Buffer): number => (pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;

test("Download PDF saves a real, one-page PDF named after the receipt", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  await goToStep(page, "Signature");
  await drawSignature(page);
  await verifyReceipt(page);

  const pdf = await downloadPdf(page);

  await expect(page.getByRole("status").filter({ hasText: "PDF saved to your downloads." })).toBeVisible();
  expect(pdf.name).toMatch(/^Official Receipt [A-Z]{2}\d{3}\.pdf$/);
  expect(pdf.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  expect(pageCount(pdf.bytes)).toBe(1);
  // a page image at print resolution, not an empty shell
  expect(pdf.bytes.length).toBeGreaterThan(50_000);
});

test("a receipt with many items becomes a multi-page PDF", async ({ page }) => {
  await page.goto("/");
  await fillValidReceipt(page);
  for (let i = 0; i < 40; i += 1) await page.getByRole("button", { name: /Add item/ }).click();
  const descriptions = page.getByLabel("Description");
  const count = await descriptions.count();
  for (let i = 1; i < count; i += 1) {
    await descriptions.nth(i).fill(`Line item number ${i} with a fairly long description that wraps`);
    await page.getByLabel("Unit price").nth(i).fill("10");
  }
  await verifyReceipt(page);

  const pdf = await downloadPdf(page);

  expect(pageCount(pdf.bytes)).toBeGreaterThan(1);
});

test.describe("on a phone that can share files", () => {
  test.beforeEach(async ({ page }) => {
    // Headless Chromium has no share sheet: stand in for the phone's and record what it gets.
    await page.addInitScript(() => {
      const shared: { name: string; type: string; size: number; inTap: boolean }[] = [];
      Object.assign(window, { __shared: shared });
      Object.defineProperty(navigator, "canShare", { value: (data: ShareData) => Boolean(data.files?.length) });
      Object.defineProperty(navigator, "share", {
        value: async (data: ShareData) => {
          // Like iOS Safari: sharing is only allowed straight after a tap.
          const inTap = navigator.userActivation?.isActive ?? false;
          for (const file of data.files ?? []) shared.push({ name: file.name, type: file.type, size: file.size, inTap });
        },
      });
    });
  });

  test("Send to customer only appears once the receipt is checked", async ({ page }) => {
    await page.goto("/");
    await fillValidReceipt(page);
    await goToStep(page, "Review & Export");
    await expect(page.getByRole("button", { name: "Send to customer" })).toHaveCount(0);

    await page.getByRole("checkbox", { name: /I have checked/ }).check();

    await expect(page.getByRole("button", { name: "Send to customer" })).toBeVisible();
  });

  test("Send to customer hands the PDF to the share sheet", async ({ page }) => {
    await page.goto("/");
    await fillValidReceipt(page);
    await verifyReceipt(page);

    await page.getByRole("button", { name: "Send to customer" }).click();

    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared.length), {
        timeout: PDF_TIMEOUT_MS,
      })
      .toBe(1);
    const [file] = await page.evaluate(
      () => (window as unknown as { __shared: { name: string; type: string; size: number; inTap: boolean }[] }).__shared,
    );
    expect(file.inTap).toBe(true);
    expect(file.type).toBe("application/pdf");
    expect(file.name).toMatch(/\.pdf$/);
    expect(file.size).toBeGreaterThan(50_000);
    await expect(page.getByRole("status").filter({ hasText: "Sent." })).toBeVisible();
  });
});
