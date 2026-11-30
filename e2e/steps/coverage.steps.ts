import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

Then(
  "I eventually see the coverage status {string}",
  async ({ page }, status: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("coverage-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(status);
  },
);

Then("I see the coverage advisor label", async ({ page }) => {
  await expect(page.getByTestId("coverage-advisor-label")).toContainText(
    "advisor decides",
  );
});

Then(
  "I see the coverage franquia {string}",
  async ({ page }, value: string) => {
    await expect(page.getByTestId("coverage-franquia")).toContainText(value);
  },
);

Then(
  "I see the coverage cites clause {string}",
  async ({ page }, clauseRef: string) => {
    await expect(page.getByTestId("coverage-citations")).toContainText(
      `Cláusula ${clauseRef}`,
    );
  },
);

When(
  "I open the coverage clause citation for {string}",
  async ({ page }, clauseRef: string) => {
    const citation = page
      .getByTestId("coverage-citations")
      .locator("li")
      .filter({ hasText: `Cláusula ${clauseRef}` })
      .first();

    await citation.getByRole("link").click();

    await expect(page).toHaveURL(
      /\/claims\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}\?page=\d+$/,
    );
  },
);
