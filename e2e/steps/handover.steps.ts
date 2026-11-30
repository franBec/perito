import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

let resolvedClaimPath: string | null = null;

function openCase(page: Page, reason: string) {
  return page
    .locator(`[data-testid="handover-case"][data-reason="${reason}"]`)
    .first();
}

function resolvedCase(page: Page, reason: string) {
  return page
    .locator(`[data-testid="handover-resolved-row"][data-reason="${reason}"]`)
    .first();
}

When("I open the handover page", async ({ page }) => {
  await page.goto("/handover");
});

Then(
  "I eventually see a handover case for {string}",
  async ({ page }, reason: string) => {
    await expect
      .poll(
        async () => {
          await page.goto("/handover");

          return openCase(page, reason).count();
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toBeGreaterThan(0);
  },
);

Then(
  "I see a recommended action for the {string} handover case",
  async ({ page }, reason: string) => {
    await expect(
      openCase(page, reason).getByTestId("handover-recommended"),
    ).not.toBeEmpty();
  },
);

Then(
  "I see the handover SLA for the {string} handover case",
  async ({ page }, reason: string) => {
    await expect(openCase(page, reason).getByTestId("handover-sla")).toHaveText(
      /On time|Due soon|Over SLA/,
    );
  },
);

When(
  "I open the handover case for {string}",
  async ({ page }, reason: string) => {
    await openCase(page, reason).locator('a[href^="/claims/"]').first().click();

    await expect(page).toHaveURL(/\/claims\/[0-9a-f-]{36}$/);
  },
);

Then("I see the escalation was not sent label", async ({ page }) => {
  await expect(page.getByTestId("escalation-card")).toContainText(
    "No email or submission was sent",
  );
});

Then(
  "I see the escalation reason {string}",
  async ({ page }, reason: string) => {
    await expect(page.getByTestId("escalation-code")).toHaveText(reason);
  },
);

When(
  "I assign the {string} handover case to me",
  async ({ page }, reason: string) => {
    await openCase(page, reason).getByTestId("handover-assign").click();

    await expect(
      openCase(page, reason).getByTestId("handover-assignee"),
    ).toContainText("Assigned to you");
  },
);

When(
  "I resolve the {string} handover case with {string} and note {string}",
  async ({ page }, reason: string, action: string, note: string) => {
    const row = openCase(page, reason);

    await row.getByTestId("handover-resolve").click();
    await row.getByTestId("handover-action").selectOption(action);
    await row.getByTestId("handover-note").fill(note);
    await row.getByTestId("handover-submit").click();
  },
);

Then(
  "I eventually see the resolved handover case for {string}",
  async ({ page }, reason: string) => {
    await expect
      .poll(
        async () => {
          await page.goto("/handover");

          return resolvedCase(page, reason).count();
        },
        { timeout: 30_000, intervals: [500] },
      )
      .toBeGreaterThan(0);

    resolvedClaimPath = await resolvedCase(page, reason)
      .locator('a[href^="/claims/"]')
      .first()
      .getAttribute("href");
  },
);

When(
  "I open the resolved handover case for {string}",
  async ({ page }, reason: string) => {
    const href =
      resolvedClaimPath ??
      (await resolvedCase(page, reason)
        .locator('a[href^="/claims/"]')
        .first()
        .getAttribute("href"));

    if (href === null) {
      throw new Error(
        "No claim link was captured from the resolved handover row",
      );
    }

    await page.goto(href);
  },
);
