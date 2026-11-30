import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { When, Then } = createBdd();

const FIELD_KEYS: Record<string, string> = {
  "Policy number": "policyNumber",
  "Insured name": "insuredName",
  NIF: "nif",
  Plate: "plate",
  "Event date and time": "eventDateTime",
  "Event place": "eventPlace",
  Description: "description",
  "Other party": "counterparty",
  Franquia: "franquia",
  "Documents attached": "documentsAttached",
};

function fieldKey(label: string): string {
  const key = FIELD_KEYS[label];

  if (key === undefined) {
    throw new Error(`Unknown claim form field label: ${label}`);
  }

  return key;
}

Then(
  "I eventually see the claim form status {string}",
  async ({ page }, status: string) => {
    await expect
      .poll(
        async () => {
          await page.reload();

          return page
            .getByTestId("claim-form-status")
            .innerText()
            .catch(() => "");
        },
        { timeout: 20_000, intervals: [500] },
      )
      .toBe(status);
  },
);

Then(
  "I see the claim form status {string}",
  async ({ page }, status: string) => {
    await expect(page.getByTestId("claim-form-status")).toHaveText(status);
  },
);

Then(
  "I see the claim form field {string} from {string}",
  async ({ page }, label: string, source: string) => {
    const key = fieldKey(label);

    await expect(page.getByTestId(`claim-form-field-${key}`)).toContainText(
      label,
    );
    await expect(page.getByTestId(`claim-form-source-${key}`)).toHaveText(
      source,
    );
  },
);

Then(
  "I see the claim form field {string} as {string}",
  async ({ page }, label: string, value: string) => {
    const key = fieldKey(label);

    await expect(page.getByTestId(`claim-form-field-${key}`)).toContainText(
      value,
    );
  },
);

Then(
  "I see the claim form needs advisor input for {string}",
  async ({ page }, label: string) => {
    await expect(page.getByTestId("claim-form-missing")).toContainText(label);
  },
);

When(
  "I fill the claim form field {string} with {string}",
  async ({ page }, label: string, value: string) => {
    const key = fieldKey(label);

    await page.getByTestId(`claim-form-input-${key}`).fill(value);
  },
);

When("I save the claim form inputs", async ({ page }) => {
  await page.getByTestId("claim-form-save").click();
});

Then("I download the claim form PDF", async ({ page }) => {
  const href = await page
    .getByTestId("claim-form-download")
    .getAttribute("href");

  expect(href).not.toBeNull();

  const origin = new URL(page.url()).origin;
  const response = await page.request.get(`${origin}${href}`);
  const body = await response.body();

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(body.subarray(0, 5).toString("latin1")).toBe("%PDF-");
});
