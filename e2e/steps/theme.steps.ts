import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

Then("the page uses the dark theme", async ({ page }) => {
  await expectTheme(page, "dark");
});

Then("the page uses the light theme", async ({ page }) => {
  await expectTheme(page, "light");
});

When("I choose the {string} theme", async ({ page }, theme: string) => {
  await page.getByRole("button", { name: "Change theme" }).click();
  await page.getByRole("menuitemradio", { name: theme }).click();
});

async function expectTheme(
  page: import("@playwright/test").Page,
  theme: "dark" | "light",
) {
  await expect(page.locator("html")).toHaveClass(
    new RegExp(`(^|\\s)${theme}(\\s|$)`),
  );
}
