import "dotenv/config";

import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";
import { defineBddConfig } from "playwright-bdd";

const testDir = defineBddConfig({
  features: "e2e/features/**/*.feature",
  steps: "e2e/steps/**/*.ts",
  outputDir: ".features-gen",
});

const isCi = Boolean(process.env.CI);
const port = 3100;
const remoteBaseUrl = process.env.PW_BASE_URL;
const baseURL = remoteBaseUrl ?? `http://localhost:${port}`;
const databaseUrl =
  process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL ?? "";
const chromePath =
  process.env.CHROME_PATH ??
  "/etc/profiles/per-user/pollito/bin/google-chrome";
const executablePath =
  !isCi && existsSync(chromePath) ? chromePath : undefined;
const slowMo = Number(process.env.PW_SLOWMO ?? 0);
const timeout = Number(process.env.PW_TIMEOUT ?? 30_000);

export default defineConfig({
  testDir,
  outputDir: "test-results",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 30_000,
  reporter: isCi
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    video: process.env.PW_VIDEO === "on" ? "on" : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          ...(executablePath ? { executablePath } : {}),
          ...(Number.isFinite(slowMo) && slowMo > 0 ? { slowMo } : {}),
        },
      },
    },
  ],
  webServer: remoteBaseUrl
    ? undefined
    : {
        command: isCi ? "pnpm start" : "pnpm dev",
        url: baseURL,
        reuseExistingServer: !isCi,
        timeout: 120_000,
        env: {
          PORT: String(port),
          DATABASE_URL: databaseUrl,
          BETTER_AUTH_URL: baseURL,
          EMAIL_GATEWAY: "mock",
          INSURER_GATEWAY: "mock",
          LLM_MODE: "fixture",
        },
      },
});
