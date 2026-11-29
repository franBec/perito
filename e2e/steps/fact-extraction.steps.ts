import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I open the first fact citation", async ({ page }) => {
  await page.getByTestId("claim-facts").locator("summary").first().click();
});

When("I open the first fact source", async ({ page }) => {
  await page.getByTestId("claim-facts").getByRole("link").first().click();

  await expect(page).toHaveURL(
    /\/claims\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}/,
  );
});

Then(
  "I see the citation quote {string}",
  async ({ page }, quote: string) => {
    await expect(
      page.getByTestId("claim-facts").getByText(quote).first(),
    ).toBeVisible();
  },
);
