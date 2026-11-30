import { readFile } from "node:fs/promises";
import path from "node:path";

import { expect, type Page } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const demoPacketDirectory = path.resolve("assets", "demo-packet");

function checklistRow(page: Page, label: string) {
  return page
    .getByTestId("document-checklist")
    .locator('li[data-testid^="checklist-item-"]')
    .filter({ hasText: label })
    .first();
}

Then(
  "I eventually see the checklist item {string} as {string}",
  async ({ page }, label: string, status: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return checklistRow(page, label)
            .getByTestId("checklist-item-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(status);
  },
);

Then(
  "I see the checklist item {string} as {string}",
  async ({ page }, label: string, status: string) => {
    await expect(
      checklistRow(page, label).getByTestId("checklist-item-status"),
    ).toHaveText(status);
  },
);

When(
  "I open the checklist evidence for {string}",
  async ({ page }, label: string) => {
    await checklistRow(page, label).getByRole("link").click();

    await expect(page).toHaveURL(
      /\/claims\/[0-9a-f-]{36}\/documents\/[0-9a-f-]{36}$/,
    );
  },
);

Then(
  "I do not see {string} in the checklist",
  async ({ page }, text: string) => {
    await expect(
      page.getByTestId("document-checklist").getByText(text),
    ).toHaveCount(0);
  },
);

When(
  "I attach the demo packet files plus an extra document",
  async ({ page }) => {
    const [policy, photo, invoice] = await Promise.all([
      readFile(path.join(demoPacketDirectory, "policy.pdf")),
      readFile(path.join(demoPacketDirectory, "damage-front.png")),
      readFile(path.join(demoPacketDirectory, "invoice.pdf")),
    ]);

    await page.locator('input[type="file"]').setInputFiles([
      { name: "policy.pdf", mimeType: "application/pdf", buffer: policy },
      { name: "damage-front.png", mimeType: "image/png", buffer: photo },
      { name: "invoice.pdf", mimeType: "application/pdf", buffer: invoice },
      {
        name: "extra-document.pdf",
        mimeType: "application/pdf",
        buffer: invoice,
      },
    ]);
  },
);
