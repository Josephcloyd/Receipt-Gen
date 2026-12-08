import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { fillValidReceipt, goToStep } from "./helpers";

const CACHE = "receipt-generator-v1";
const WARM_TIMEOUT_MS = 45_000;

const cachedUrls = (page: Page): Promise<string[]> =>
  page.evaluate(async (name) => (await (await caches.open(name)).keys()).map((request) => request.url), CACHE);

/** Waits until the worker is in charge and has finished saving the app for offline use. */
async function waitUntilSavedForOffline(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  let previous = -1;
  await expect(async () => {
    const urls = await cachedUrls(page);
    const isSettled = urls.length === previous && urls.some((url) => url.endsWith(".woff2"));
    previous = urls.length;
    expect(isSettled).toBe(true);
  }).toPass({ timeout: WARM_TIMEOUT_MS, intervals: [1500] });
}

test("the app can be installed: manifest and icons are served", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();

  expect(manifest).toMatchObject({ name: "Receipt Generator", start_url: "/", display: "standalone" });
  for (const icon of manifest.icons as { src: string }[]) {
    const response = await request.get(icon.src);
    expect(response.headers()["content-type"]).toBe("image/png");
  }
});

test("after one visit, the app opens and makes receipts with no internet", async ({ page, context }) => {
  await page.goto("/");
  await waitUntilSavedForOffline(page);

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole("heading", { level: 1, name: "Receipt Generator" })).toBeVisible();
  await fillValidReceipt(page);
  await goToStep(page, "Review & Export");
  await page.getByRole("checkbox", { name: /I have checked/ }).check();
  const downloadPromise = page.waitForEvent("download", { timeout: WARM_TIMEOUT_MS });
  await page.getByRole("button", { name: "Download image" }).click();
  const image = await readFile(await (await downloadPromise).path());

  expect([...image.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  await context.setOffline(false);
});
