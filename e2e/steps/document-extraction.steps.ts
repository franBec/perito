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

Then(
  "I eventually can open the text for {string}",
  async ({ page }, filename: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .locator("#documents")
            .getByRole("row")
            .filter({ hasText: filename })
            .getByRole("link", { name: "View text" })
            .isVisible()
            .catch(() => false);
        },
        { timeout: 15_000, intervals: [500] },
      )
      .toBe(true);
  },
);

When("I open the text for {string}", async ({ page }, filename: string) => {
  await page
    .locator("#documents")
    .getByRole("row")
    .filter({ hasText: filename })
    .getByRole("link", { name: "View text" })
    .click();

  await expect(page).toHaveURL(
    /\/claims\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}/,
  );
});

When("I go back to the claim", async ({ page }) => {
  await page.getByRole("link", { name: /Back to claim/ }).click();

  await expect(page).toHaveURL(
    /\/claims\/[0-9a-f-]{36}(?:#documents)?$/,
  );
  await expect(page.locator("#documents")).toBeVisible();
});
