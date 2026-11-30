import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

let lastClaimPath: string | null = null;

function queueItem(page: Page, type: "EMAIL_SEND" | "CLAIM_SUBMIT") {
  return page.locator(
    `[data-testid="approval-item"][data-approval-type="${type}"]`,
  );
}

When("I open the approvals page", async ({ page }) => {
  await page.goto("/approvals");
});

Then(
  "I eventually see a client email approval for {string}",
  async ({ page }, text: string) => {
    await expect
      .poll(
        async () => {
          await page.goto("/approvals");

          return queueItem(page, "EMAIL_SEND")
            .filter({ hasText: text })
            .count();
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBeGreaterThan(0);

    lastClaimPath = await queueItem(page, "EMAIL_SEND")
      .filter({ hasText: text })
      .first()
      .locator('a[href^="/claims/"]')
      .first()
      .getAttribute("href");
  },
);

Then(
  "I eventually see a submission approval for {string}",
  async ({ page }, text: string) => {
    await expect
      .poll(
        async () => {
          await page.goto("/approvals");

          return queueItem(page, "CLAIM_SUBMIT")
            .filter({ hasText: text })
            .count();
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBeGreaterThan(0);
  },
);

Then("I see the approvals queue age", async ({ page }) => {
  await expect(page.getByTestId("approval-age").first()).toContainText("SLA");
});

When("I approve the email from the queue", async ({ page }) => {
  const item = queueItem(page, "EMAIL_SEND").first();

  lastClaimPath = await item
    .locator('a[href^="/claims/"]')
    .first()
    .getAttribute("href");
  await item.getByTestId("approval-approve").click();
});

Then("I eventually see no approval for the claim", async ({ page }) => {
  if (lastClaimPath === null) {
    throw new Error("No claim link was captured from the approvals queue");
  }

  const claimPath = lastClaimPath;

  await expect
    .poll(
      async () => {
        await page.goto("/approvals");

        return page
          .locator(`[data-testid="approval-item"] a[href="${claimPath}"]`)
          .count();
      },
      { timeout: 20_000, intervals: [500] },
    )
    .toBe(0);
});

When("I open the claim page from the approvals queue", async ({ page }) => {
  if (lastClaimPath === null) {
    lastClaimPath = await page
      .locator('[data-testid="approval-item"] a[href^="/claims/"]')
      .first()
      .getAttribute("href");
  }

  if (lastClaimPath === null) {
    throw new Error("No claim link was captured from the approvals queue");
  }

  await page.goto(lastClaimPath);
});

When("I open the claim page from the submission approval", async ({ page }) => {
  const href = await queueItem(page, "CLAIM_SUBMIT")
    .filter({ hasText: "atlantica-claim-form.pdf" })
    .last()
    .locator('a[href^="/claims/"]')
    .first()
    .getAttribute("href");

  if (href === null) {
    throw new Error("No claim link was captured from the submission approval");
  }

  await page.goto(href);
});
