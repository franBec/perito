import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const SEEDED_CLAIM_ID = "33333333-3333-4333-8333-333333333333";

When("I open the seeded claim", async ({ page }) => {
  await page.goto(`/claims/${SEEDED_CLAIM_ID}`);
});

Then("I see the audit badge", async ({ page }) => {
  await expect(page.getByTestId("claim-audit-badge")).toBeVisible();
});
