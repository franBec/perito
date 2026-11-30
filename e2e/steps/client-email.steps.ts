import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function emailCard(page: Page) {
  return page.getByTestId("client-email-card");
}

Then(
  "I eventually see the client email awaiting approval",
  async ({ page }) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("client-email-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe("Awaiting approval");
  },
);

Then(
  "the client email subject contains {string}",
  async ({ page }, text: string) => {
    await expect(page.getByTestId("client-email-subject")).toHaveValue(
      new RegExp(escapeRegExp(text)),
    );
  },
);

Then(
  "the client email body contains {string}",
  async ({ page }, text: string) => {
    await expect(page.getByTestId("client-email-body")).toHaveValue(
      new RegExp(escapeRegExp(text)),
    );
  },
);

When(
  "I edit the client email body to include {string}",
  async ({ page }, text: string) => {
    const body = page.getByTestId("client-email-body");
    const current = await body.inputValue();

    await body.fill(`${current}\n\n${text}`);
  },
);

When("I approve the client email", async ({ page }) => {
  await page.getByTestId("client-email-approve").click();
});

When(
  "I reject the client email with reason {string}",
  async ({ page }, reason: string) => {
    await page.getByTestId("client-email-reason").fill(reason);
    await page.getByTestId("client-email-reject").click();
  },
);

When("I simulate the client reply", async ({ page }) => {
  await page.getByTestId("simulate-client-reply").click();
});

Then(
  "I eventually see the client email as {string}",
  async ({ page }, status: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("client-email-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(status);
  },
);

Then(
  "I see the client email outbox status {string}",
  async ({ page }, status: string) => {
    await expect(
      page.getByTestId("client-email-outbox-status"),
    ).toHaveText(status);
  },
);

Then(
  "I see the client email was decided by {string}",
  async ({ page }, actor: string) => {
    await expect(
      page.getByTestId("client-email-decided-by"),
    ).toContainText(actor);
  },
);

Then(
  "I see the client email rejection reason {string}",
  async ({ page }, reason: string) => {
    await expect(emailCard(page)).toContainText(reason);
  },
);
