import { createHash, timingSafeEqual } from "node:crypto";

export type DemoResetMode = "TOKEN" | "OPEN" | "DISABLED";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * A timing-safe comparison for the demo reset token. The token is optional at
 * build time, so a missing expectation always refuses the request.
 */
export function verifyDemoResetToken(
  provided: string | null | undefined,
  expected: string | undefined,
): boolean {
  if (expected === undefined || expected.length === 0) {
    return false;
  }

  if (provided === null || provided === undefined || provided.length === 0) {
    return false;
  }

  return timingSafeEqual(digest(provided), digest(expected));
}

/**
 * The settings reset fails closed in production. Without a configured token it
 * stays open in development and test so the local demo keeps one-click reset.
 * The API never uses the open mode; it is always token-only.
 */
export function demoResetMode(input: {
  token: string | undefined;
  nodeEnv: "development" | "test" | "production";
}): DemoResetMode {
  if (input.token !== undefined && input.token.length > 0) {
    return "TOKEN";
  }

  return input.nodeEnv === "production" ? "DISABLED" : "OPEN";
}

export function isDemoResetAuthorized(input: {
  mode: DemoResetMode;
  provided: string;
  expected: string | undefined;
}): boolean {
  if (input.mode === "OPEN") {
    return true;
  }

  if (input.mode === "DISABLED") {
    return false;
  }

  return verifyDemoResetToken(input.provided, input.expected);
}
