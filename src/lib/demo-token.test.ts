import { describe, expect, it } from "vitest";

import {
  demoResetMode,
  isDemoResetAuthorized,
  verifyDemoResetToken,
} from "./demo-token";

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

describe("demo reset mode", () => {
  it("requires the token when one is configured", () => {
    expect(demoResetMode({ token: TOKEN, nodeEnv: "development" })).toBe(
      "TOKEN",
    );
    expect(demoResetMode({ token: TOKEN, nodeEnv: "production" })).toBe(
      "TOKEN",
    );
  });

  it("opens only outside production when no token is configured", () => {
    expect(demoResetMode({ token: undefined, nodeEnv: "development" })).toBe(
      "OPEN",
    );
    expect(demoResetMode({ token: undefined, nodeEnv: "test" })).toBe("OPEN");
    expect(demoResetMode({ token: undefined, nodeEnv: "production" })).toBe(
      "DISABLED",
    );
  });
});

describe("demo reset authorization", () => {
  it("authorizes the open development mode", () => {
    expect(
      isDemoResetAuthorized({
        mode: "OPEN",
        provided: "",
        expected: undefined,
      }),
    ).toBe(true);
  });

  it("requires the configured token in token mode", () => {
    expect(
      isDemoResetAuthorized({
        mode: "TOKEN",
        provided: TOKEN,
        expected: TOKEN,
      }),
    ).toBe(true);
    expect(
      isDemoResetAuthorized({
        mode: "TOKEN",
        provided: "wrong",
        expected: TOKEN,
      }),
    ).toBe(false);
    expect(
      isDemoResetAuthorized({
        mode: "TOKEN",
        provided: "",
        expected: TOKEN,
      }),
    ).toBe(false);
  });

  it("never authorizes the disabled mode", () => {
    expect(
      isDemoResetAuthorized({
        mode: "DISABLED",
        provided: TOKEN,
        expected: undefined,
      }),
    ).toBe(false);
  });
});
