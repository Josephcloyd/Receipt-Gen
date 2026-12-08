import { expect, test } from "@playwright/test";
import { goToStep } from "./helpers";

const SPLASH_GONE_MS = 6_000;

test.describe("GetLaunch PH intro splash", () => {
  test("plays on the first visit, then gets out of the way", async ({ page }) => {
    await page.goto("/");
    const splash = page.getByTestId("intro-splash");

    await expect(splash).toBeVisible();
    await expect(splash).toBeHidden({ timeout: SPLASH_GONE_MS });
    // The builder takes clicks once the splash has gone.
    await goToStep(page, "Details");
    await expect(page.getByLabel("Payer name")).toBeVisible();
  });

  test("does not replay on a reload in the same session", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("intro-splash")).toBeHidden({ timeout: SPLASH_GONE_MS });

    await page.reload();

    await expect(page.locator("html")).not.toHaveClass(/intro-splash/);
    await expect(page.getByTestId("intro-splash")).toBeHidden();
  });

  test("never plays for people who prefer reduced motion", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", baseURL });
    const page = await context.newPage();

    await page.goto("/");

    await expect(page.locator("html")).not.toHaveClass(/intro-splash/);
    await expect(page.getByTestId("intro-splash")).toBeHidden();
    await context.close();
  });
});
