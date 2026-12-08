import { test as base } from "@playwright/test";
import { INTRO_SESSION_KEY } from "../../src/lib/intro-splash/intro-splash";

/**
 * Pages that behave like a visitor who already saw the GetLaunch PH intro this session,
 * so flow tests don't wait ~3s behind the splash. intro-splash.spec.ts covers the intro.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.addInitScript((key) => sessionStorage.setItem(key, "1"), INTRO_SESSION_KEY);
    await provide(page);
  },
});

export { expect } from "@playwright/test";
