import { createBdd } from "playwright-bdd";

const { AfterStep } = createBdd();

const paceMs = Number(process.env.PW_PACE_MS ?? 0);

// Recording only: hold each Gherkin step long enough to read the result.
AfterStep(async ({ page }) => {
  if (Number.isFinite(paceMs) && paceMs > 0) {
    await page.waitForTimeout(paceMs);
  }
});
