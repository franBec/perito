import { describe, expect, it } from "vitest";

import { verifyDemoResetToken } from "./demo-token";

const TOKEN = "demo-reset-token-that-is-long-enough";

describe("demo reset token", () => {
  it("accepts the expected token", () => {
    expect(verifyDemoResetToken(TOKEN, TOKEN)).toBe(true);
  });

  it("refuses a different token", () => {
    expect(verifyDemoResetToken(`${TOKEN}-other`, TOKEN)).toBe(false);
  });

  it("refuses an empty token", () => {
    expect(verifyDemoResetToken("", TOKEN)).toBe(false);
    expect(verifyDemoResetToken(null, TOKEN)).toBe(false);
  });

  it("refuses when no token is configured", () => {
    expect(verifyDemoResetToken(TOKEN, undefined)).toBe(false);
    expect(verifyDemoResetToken(TOKEN, "")).toBe(false);
  });
});
