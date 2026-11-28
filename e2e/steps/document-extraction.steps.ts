import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I attach a broken PDF", async ({ page }) => {
  await page.locator('input[type="file"]').setInputFiles({
    name: "broken.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\n"),
  });
});

Then("I eventually see {string}", async ({ page }, text: string) => {
  await expect
    .poll(
      async () => {
        await page.reload();

        return page
          .getByText(text)
          .first()
          .isVisible()
          .catch(() => false);
      },
      { timeout: 15_000, intervals: [500] },
    )
    .toBe(true);
});
