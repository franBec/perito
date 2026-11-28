import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Given, When, Then } = createBdd();

Given("I am on the login page", async ({ page }) => {
  await page.goto("/login");
});

When("I sign in with the demo password", async ({ page }) => {
  const password = process.env.DEMO_PASSWORD;

  if (!password) {
    throw new Error("DEMO_PASSWORD is not set");
  }

  await signIn(page, password);
});

When("I sign in with {string}", async ({ page }, password: string) => {
  await signIn(page, password);
});

Then("I see the claims desk", async ({ page }) => {
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Overview" }),
  ).toBeVisible();
});

When("I reload the page", async ({ page }) => {
  await page.reload();
});

Then("I still see the claims desk", async ({ page }) => {
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Overview" }),
  ).toBeVisible();
});

Then("I see {string}", async ({ page }, text: string) => {
  await expect(page.getByText(text).first()).toBeVisible();
});

async function signIn(
  page: import("@playwright/test").Page,
  password: string,
) {
  await page.getByLabel("Demo password").fill(password);
  await page.getByRole("button", { name: "Enter demo" }).click();
}
