import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

let demoClaimPath: string | null = null;

When("I open the settings page", async ({ page }) => {
  await page.goto("/settings");
});

Then("I see the demo mode banner", async ({ page }) => {
  await expect(page.getByTestId("demo-banner")).toBeVisible();
});

Then("I see the demo reset controls", async ({ page }) => {
  await expect(page.getByTestId("demo-reset-card")).toBeVisible();
});

Then("I see the demo packet controls", async ({ page }) => {
  await expect(page.getByTestId("demo-packet-card")).toBeVisible();
});

Then("I see the demo evals controls", async ({ page }) => {
  await expect(page.getByTestId("demo-evals-card")).toBeVisible();
});

When("I load the demo packet from settings", async ({ page }) => {
  await page.getByTestId("demo-packet-load").click();
});

When("I remember the demo claim", async ({ page }) => {
  demoClaimPath = page.url();
});

When(
  "I simulate the client reply for the demo claim from settings",
  async ({ page }) => {
    const claimId = demoClaimPath?.match(/\/claims\/([0-9a-f-]{36})/)?.[1];

    if (claimId === undefined) {
      throw new Error("The demo claim path was not recorded.");
    }

    await page.getByTestId("demo-reply-claim").selectOption(claimId);
    await page.getByTestId("demo-reply-submit").click();
  },
);

Then("I see the client reply was added", async ({ page }) => {
  await expect(page.getByTestId("demo-reply-result")).toContainText(
    "friendly statement was added",
  );
});

When("I open the replied claim", async ({ page }) => {
  if (demoClaimPath === null) {
    throw new Error("The demo claim path was not recorded.");
  }

  await page.goto(demoClaimPath);
});
