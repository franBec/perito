import { describe, expect, it } from "vitest";

import { CLAIM_STATES, CLAIM_STATE_LABELS, claimStateLabel } from "./claim";

describe("claim state labels", () => {
  it("labels every claim state", () => {
    expect(Object.keys(CLAIM_STATE_LABELS)).toHaveLength(CLAIM_STATES.length);

    for (const state of CLAIM_STATES) {
      expect(CLAIM_STATE_LABELS[state]).toBeTruthy();
    }
  });

  it("uses the English received label", () => {
    expect(claimStateLabel("RECEIVED")).toBe("Received");
  });
});
