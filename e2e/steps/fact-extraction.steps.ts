import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I open the first fact citation", async ({ page }) => {
  await page.getByTestId("claim-facts").locator("summary").first().click();
});

Then(
  "I see the citation quote {string}",
  async ({ page }, quote: string) => {
    await expect(
      page.getByTestId("claim-facts").getByText(quote).first(),
    ).toBeVisible();
  },
);
