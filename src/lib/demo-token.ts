import { createHash, timingSafeEqual } from "node:crypto";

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
