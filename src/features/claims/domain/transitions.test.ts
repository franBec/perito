import { describe, expect, it } from "vitest";

import type { ClaimState } from "./claim";
import {
  CLAIM_STATE_TRANSITIONS,
  canTransitionClaimState,
} from "./transitions";

const MAIN_PATH: readonly [ClaimState, ClaimState][] = [
  ["RECEIVED", "TRIAGED"],
  ["TRIAGED", "MATCHED"],
  ["MATCHED", "DOCS_CHECKED"],
  ["DOCS_CHECKED", "DOCS_PENDING"],
  ["DOCS_PENDING", "READY"],
  ["READY", "COVERAGE_CHECKED"],
  ["COVERAGE_CHECKED", "FORM_FILLED"],
  ["FORM_FILLED", "AWAITING_APPROVAL"],
  ["AWAITING_APPROVAL", "SUBMITTED"],
  ["SUBMITTED", "CLOSED"],
];

describe("claim state transitions", () => {
  it("allows every main-path edge", () => {
    for (const [from, to] of MAIN_PATH) {
      expect(canTransitionClaimState(from, to)).toBe(true);
    }
  });

  it("allows DOCS_CHECKED -> READY when no documents are missing", () => {
    expect(canTransitionClaimState("DOCS_CHECKED", "READY")).toBe(true);
  });

  it("rejects skipping a step", () => {
    expect(canTransitionClaimState("RECEIVED", "MATCHED")).toBe(false);
  });

  it("allows AWAITING_APPROVAL -> NEEDS_HUMAN", () => {
    expect(canTransitionClaimState("AWAITING_APPROVAL", "NEEDS_HUMAN")).toBe(
      true,
    );
  });

  it("rejects NEEDS_HUMAN -> TRIAGED", () => {
    expect(canTransitionClaimState("NEEDS_HUMAN", "TRIAGED")).toBe(false);
  });

  it("allows only the handover resume edges out of NEEDS_HUMAN", () => {
    expect(CLAIM_STATE_TRANSITIONS.NEEDS_HUMAN).toEqual([
      "RECEIVED",
      "MATCHED",
      "DOCS_PENDING",
      "READY",
      "COVERAGE_CHECKED",
      "FORM_FILLED",
      "DEAD",
    ]);
  });

  it("allows NEEDS_HUMAN -> DEAD for a closed handover", () => {
    expect(canTransitionClaimState("NEEDS_HUMAN", "DEAD")).toBe(true);
  });

  it("rejects CLOSED -> NEEDS_HUMAN", () => {
    expect(canTransitionClaimState("CLOSED", "NEEDS_HUMAN")).toBe(false);
  });

  it("rejects DEAD -> NEEDS_HUMAN", () => {
    expect(canTransitionClaimState("DEAD", "NEEDS_HUMAN")).toBe(false);
  });

  it("rejects self transitions", () => {
    expect(canTransitionClaimState("RECEIVED", "RECEIVED")).toBe(false);
  });

  it("keeps RETRYING unreachable", () => {
    const incoming = Object.values(CLAIM_STATE_TRANSITIONS).filter((edges) =>
      edges.includes("RETRYING"),
    );

    expect(incoming).toEqual([]);
  });

  it("defines edges for every state", () => {
    expect(Object.keys(CLAIM_STATE_TRANSITIONS)).toHaveLength(14);
  });
});
