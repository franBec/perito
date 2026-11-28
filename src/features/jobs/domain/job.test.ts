import { describe, expect, it } from "vitest";

import { JOB_STATUSES } from "./job";
import { backoffDelayMs, shouldRetry } from "./retry";

describe("job backoff", () => {
  it("doubles from the base delay", () => {
    expect(backoffDelayMs(1, 1000, 60_000)).toBe(1000);
    expect(backoffDelayMs(2, 1000, 60_000)).toBe(2000);
    expect(backoffDelayMs(3, 1000, 60_000)).toBe(4000);
  });

  it("clamps at the max delay", () => {
    expect(backoffDelayMs(10, 1000, 60_000)).toBe(60_000);
  });

  it("treats attempts below one as the first attempt", () => {
    expect(backoffDelayMs(0, 1000, 60_000)).toBe(1000);
    expect(backoffDelayMs(-3, 1000, 60_000)).toBe(1000);
  });

  it("does not exponentiate into a fraction", () => {
    expect(Number.isInteger(backoffDelayMs(2.7, 1000, 60_000))).toBe(true);
  });
});

describe("retry classification", () => {
  it("retries a retryable failure below max attempts", () => {
    expect(
      shouldRetry({ attempts: 1, maxAttempts: 5, retryable: true }),
    ).toBe(true);
  });

  it("stops on the last attempt", () => {
    expect(
      shouldRetry({ attempts: 5, maxAttempts: 5, retryable: true }),
    ).toBe(false);
  });

  it("never retries a terminal failure", () => {
    expect(
      shouldRetry({ attempts: 1, maxAttempts: 5, retryable: false }),
    ).toBe(false);
  });
});

describe("job statuses", () => {
  it("lists the durable lifecycle states", () => {
    expect(JOB_STATUSES).toEqual([
      "PENDING",
      "RUNNING",
      "COMPLETED",
      "DEAD",
    ]);
  });
});
