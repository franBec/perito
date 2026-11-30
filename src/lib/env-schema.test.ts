import { describe, expect, it } from "vitest";

import { envSchema } from "./env-schema";

const base = {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://perito:perito@localhost:5433/perito",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  DEMO_EMAIL: "demo@perito.pt",
  DEMO_PASSWORD: "perito-demo",
};

describe("demo environment", () => {
  it("defaults demo mode to on", () => {
    const parsed = envSchema.safeParse(base);

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.DEMO_MODE).toBe(true);
  });

  it("parses an explicit false demo mode", () => {
    const parsed = envSchema.safeParse({ ...base, DEMO_MODE: "false" });

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.DEMO_MODE).toBe(false);
  });

  it("treats empty demo values as unset", () => {
    const parsed = envSchema.safeParse({
      ...base,
      DEMO_RESET_TOKEN: "",
      DEMO_NOW: "",
    });

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.DEMO_RESET_TOKEN).toBeUndefined();
    expect(parsed.success && parsed.data.DEMO_NOW).toBeUndefined();
  });

  it("rejects a short reset token", () => {
    const parsed = envSchema.safeParse({ ...base, DEMO_RESET_TOKEN: "short" });

    expect(parsed.success).toBe(false);
  });

  it("accepts an ISO demo clock and rejects a bad one", () => {
    const valid = envSchema.safeParse({
      ...base,
      DEMO_NOW: "2026-11-30T09:00:00.000Z",
    });
    const invalid = envSchema.safeParse({ ...base, DEMO_NOW: "not-a-date" });

    expect(valid.success).toBe(true);
    expect(invalid.success).toBe(false);
  });
});
