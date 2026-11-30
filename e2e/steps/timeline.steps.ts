import { expect } from "@playwright/test";
import { createBdd } from "playwright-bdd";

const { Before, When, Then } = createBdd();

let traceExport: unknown = null;

Before(async ({ $testInfo, $tags }) => {
  if ($tags.includes("@flow:timeline")) {
    $testInfo.setTimeout(120_000);
  }
});

When("I open the case timeline", async ({ page }) => {
  await Promise.all([
    page.waitForURL(/\/timeline/),
    page.getByTestId("claim-timeline-link").click(),
  ]);
});

Then(
  "I see the timeline event {string}",
  async ({ page }, label: string) => {
    await expect(
      page.getByTestId("timeline-event").filter({ hasText: label }).first(),
    ).toBeVisible();
  },
);

Then("I see the audit status {string}", async ({ page }, status: string) => {
  await expect(page.getByTestId("claim-audit-badge")).toHaveText(status);
});

When(
  "I open the trace from the timeline event {string}",
  async ({ page }, label: string) => {
    const event = page
      .getByTestId("timeline-event")
      .filter({ hasText: label })
      .first();

    await Promise.all([
      page.waitForURL(/\/runs\//),
      event.getByTestId("timeline-run-link").click(),
    ]);
  },
);

Then(
  "I see the trace run kind {string}",
  async ({ page }, kind: string) => {
    await expect(page.getByTestId("trace-run-kind")).toHaveText(kind);
  },
);

Then("I see a trace step", async ({ page }) => {
  await expect(page.getByTestId("trace-step").first()).toBeVisible();
});

Then("I see a trace call", async ({ page }) => {
  await expect(page.getByTestId("trace-call").first()).toBeVisible();
});

When("I download the trace JSON", async ({ page }) => {
  const href = await page
    .getByTestId("trace-download")
    .getAttribute("href");

  expect(href).not.toBeNull();

  const response = await page.request.get(href ?? "");

  expect(response.status()).toBe(200);
  traceExport = await response.json();
});

Then("the trace JSON is valid and contains no secrets", async () => {
  expect(traceExport).not.toBeNull();

  const parsed = traceExport as {
    schemaVersion: string;
    run: { kind: string };
    steps: unknown[];
    calls: unknown[];
  };
  const serialized = JSON.stringify(parsed);

  expect(parsed.schemaVersion).toBe("perito.trace/v1");
  expect(parsed.run.kind).toBe("COVERAGE");
  expect(parsed.steps.length).toBeGreaterThan(0);
  expect(parsed.calls.length).toBeGreaterThan(0);
  expect(serialized).not.toMatch(
    /OPENROUTER_API_KEY|sk-[A-Za-z0-9]{16,}|Bearer\s/,
  );
});

When("I open the audit page", async ({ page }) => {
  if ((await page.getByTestId("claim-audit-badge").count()) === 0) {
    await page.goBack();
  }

  await Promise.all([
    page.waitForURL(/\/audit/),
    page.getByTestId("claim-audit-badge").click(),
  ]);
});

Then(
  "I see the audit chain status {string}",
  async ({ page }, status: string) => {
    await expect(page.getByTestId("audit-status")).toHaveText(status);
  },
);

Then("I see at least one audit event", async ({ page }) => {
  await expect(page.getByTestId("audit-event").first()).toBeVisible();
});
