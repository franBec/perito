import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  CLAIM_FACTS_PROMPT_VERSION,
  CLAIM_FACTS_SYSTEM_PROMPT,
} from "./claim-facts-prompt";
import {
  COVERAGE_PROMPT_VERSION,
  COVERAGE_SYSTEM_PROMPT,
} from "./coverage-prompt";
import {
  POLICY_CLAUSES_PROMPT_VERSION,
  POLICY_CLAUSES_SYSTEM_PROMPT,
} from "./policy-clauses-prompt";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Prompt snapshot guard.
 *
 * The fixture LLM does not read prompt text, so mock evals cannot measure a
 * prompt change. This test fails when a system prompt changes without an
 * explicit update, which forces the author to bump the prompt version and run
 * the live eval for the metric delta.
 */
describe("prompt snapshots", () => {
  it("pins the claim facts system prompt", () => {
    expect(CLAIM_FACTS_PROMPT_VERSION).toBe("claim-facts/v1");
    expect(sha256(CLAIM_FACTS_SYSTEM_PROMPT)).toBe(
      "63717b403ca283f4891feec806b243d639ec96cf4142a0384281af3d69a13c07",
    );
  });

  it("pins the policy clauses system prompt", () => {
    expect(POLICY_CLAUSES_PROMPT_VERSION).toBe("policy-clauses/v1");
    expect(sha256(POLICY_CLAUSES_SYSTEM_PROMPT)).toBe(
      "ff921a3ebb463a71c9a6ea3689d44024be3d05811e6707ba91408e4eea3c91c9",
    );
  });

  it("pins the coverage system prompt", () => {
    expect(COVERAGE_PROMPT_VERSION).toBe("coverage/v1");
    expect(sha256(COVERAGE_SYSTEM_PROMPT)).toBe(
      "0f4c9f4b344b297f4ddb2c97caba29092bac0ba78d522f89f7448469a27e81de",
    );
  });
});
