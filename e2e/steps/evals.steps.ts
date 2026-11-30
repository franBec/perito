import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I open the evals page", async ({ page }) => {
  await page.goto("/evals");
});

Then("I see the eval run status {string}", async ({ page }, status: string) => {
  const badge = page.getByTestId("eval-run-status");

  if ((await badge.count()) === 0) {
    throw new Error(
      "No eval run found. Run `pnpm eval:mock` before the BDD suite.",
    );
  }

  await expect(badge).toHaveText(status);
});

Then("I see the eval mode {string}", async ({ page }, mode: string) => {
  await expect(page.getByTestId("eval-run-mode")).toHaveText(mode);
});

Then(
  "I see the eval pass rate {string}",
  async ({ page }, passRate: string) => {
    await expect(page.getByTestId("eval-metric-pass-rate")).toHaveText(
      passRate,
    );
  },
);

Then("I see the eval metric {string}", async ({ page }, label: string) => {
  await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
});

Then(
  "I see the eval case {string} as {string}",
  async ({ page }, caseKey: string, status: string) => {
    const row = page
      .getByTestId("eval-case-row")
      .filter({ hasText: caseKey })
      .first();

    await expect(row).toBeVisible();
    await expect(row.getByTestId("eval-case-status")).toHaveText(status);
  },
);

Then("I do not see an eval case failure", async ({ page }) => {
  await expect(page.getByTestId("eval-case-failure")).toHaveCount(0);
});

When(
  "I open the eval case claim {string}",
  async ({ page }, caseKey: string) => {
    const row = page
      .getByTestId("eval-case-row")
      .filter({ hasText: caseKey })
      .first();

    await Promise.all([
      page.waitForURL(/\/claims\/[0-9a-f-]{36}$/),
      row.getByTestId("eval-case-claim-link").click(),
    ]);
  },
);

Then("I see the eval case badge", async ({ page }) => {
  await expect(page.getByTestId("claim-eval-badge")).toHaveText("Eval case");
});

When("I open the claims list", async ({ page }) => {
  await page.goto("/claims");
});

Then(
  "I do not see the eval claim {string}",
  async ({ page }, summary: string) => {
    await expect(page.getByText(summary)).toHaveCount(0);
  },
);
