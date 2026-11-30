import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

When("I request submission approval", async ({ page }) => {
  await page.getByTestId("claim-submission-request").click();
});

Then(
  "I eventually see the claim submission status {string}",
  async ({ page }, status: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("claim-submission-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(status);
  },
);

Then(
  "I see the claim submission status {string}",
  async ({ page }, status: string) => {
    await expect(page.getByTestId("claim-submission-status")).toHaveText(
      status,
    );
  },
);

When("I enable the simulated insurer outage", async ({ page }) => {
  await page.getByTestId("claim-submission-outage").check();
});

When("I approve the submission", async ({ page }) => {
  await page.getByTestId("claim-submission-approve").click();
});

When(
  "I reject the submission with reason {string}",
  async ({ page }, reason: string) => {
    await page.getByTestId("claim-submission-reason").fill(reason);
    await page.getByTestId("claim-submission-reject").click();
  },
);

Then("I see the submission receipt reference", async ({ page }) => {
  await expect(page.getByTestId("claim-submission-reference")).toHaveText(
    /^ATL-[A-F0-9]{10}$/,
  );
});

Then("I see the submission finish without a reload", async ({ page }) => {
  // The approve action refreshes once into Submitting. Only the auto-refresh
  // island can move the card to Submitted.
  await expect(page.getByTestId("claim-submission-status")).toHaveText(
    "Submitted",
    { timeout: 20_000 },
  );
});

Then(
  "I see the submission took {int} attempts",
  async ({ page }, attempts: number) => {
    await expect(page.getByTestId("claim-submission-attempts")).toContainText(
      `${attempts} attempts`,
    );
  },
);

Then(
  "I see the submission gateway {string}",
  async ({ page }, gateway: string) => {
    await expect(page.getByTestId("claim-submission-gateway")).toHaveText(
      gateway,
    );
  },
);

Then("I see no submission receipt", async ({ page }) => {
  await expect(page.getByTestId("claim-submission-reference")).toHaveCount(0);
  await expect(page.getByTestId("claim-submission-card")).toContainText(
    "No submission was sent",
  );
});
