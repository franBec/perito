import path from "node:path";

import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const demoPacketDirectory = path.resolve("assets", "demo-packet");

When("I open the new claim page", async ({ page }) => {
  await page.goto("/claims/new");
});

When(
  "I fill the claim email subject with {string}",
  async ({ page }, subject: string) => {
    await page.getByLabel("Email subject").fill(subject);
  },
);

When("I attach the demo packet files", async ({ page }) => {
  await page
    .locator('input[type="file"]')
    .setInputFiles([
      path.join(demoPacketDirectory, "policy.pdf"),
      path.join(demoPacketDirectory, "damage-front.png"),
      path.join(demoPacketDirectory, "damage-rear.png"),
      path.join(demoPacketDirectory, "invoice.pdf"),
    ]);
});

When("I attach an unsupported text file", async ({ page }) => {
  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("This is not a claim document."),
  });
});

When("I submit the claim packet", async ({ page }) => {
  await page.getByRole("button", { name: "Create claim" }).click();
});

When("I load the demo packet", async ({ page }) => {
  await page.getByRole("button", { name: "Load demo packet" }).click();
});

Then("I land on a claim detail page", async ({ page }) => {
  // The first navigation in a dev run may wait for Next to compile the route
  // and the server action. A real failure still fails, just later.
  await expect(page).toHaveURL(/\/claims\/[0-9a-f-]{36}$/, {
    timeout: 20_000,
  });
});

Then("I remain on the new claim page", async ({ page }) => {
  await expect(page).toHaveURL(/\/claims\/new$/);
});

Then(
  "I do not see a claim titled {string}",
  async ({ page }, subject: string) => {
    await page.goto("/claims");
    await expect(page.getByText(subject)).toHaveCount(0);
  },
);
