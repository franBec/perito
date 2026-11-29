import path from "node:path";

import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const demoPacketDirectory = path.resolve("assets", "demo-packet");

Then(
  "I eventually see the claim state {string}",
  async ({ page }, state: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("claim-state")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(state);
  },
);

When(
  "I attach the packet with the wrong policy number",
  async ({ page }) => {
    await page.locator('input[type="file"]').setInputFiles([
      path.join(demoPacketDirectory, "policy-wrong-number.pdf"),
      path.join(demoPacketDirectory, "invoice.pdf"),
    ]);
  },
);

When(
  "I open the policy clause citation for {string}",
  async ({ page }, clauseRef: string) => {
    const clause = page
      .getByTestId("policy-clauses")
      .locator("li")
      .filter({ hasText: `Cláusula ${clauseRef}` })
      .first();

    await clause.getByRole("link").click();

    await expect(page).toHaveURL(
      /\/claims\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}\?page=\d+$/,
    );
  },
);
