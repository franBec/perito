import { describe, expect, it } from "vitest";

import type { ClaimState } from "../domain/claim";
import type { ClaimSubmissionStatus } from "../domain/claim-submission";
import type { ClaimDetail, ClaimFormStatus } from "./dto";
import {
  claimStateWaitingForWorker,
  claimWaitingForWorker,
} from "./worker-progress";

function detail(
  state: ClaimState,
  options: {
    formStatus?: ClaimFormStatus;
    submissionStatus?: ClaimSubmissionStatus;
  } = {},
): Pick<ClaimDetail, "state" | "form" | "submission"> {
  return {
    state,
    form: { status: options.formStatus ?? "NONE" },
    submission: { status: options.submissionStatus ?? "NONE" },
  } as Pick<ClaimDetail, "state" | "form" | "submission">;
}

describe("claim worker progress", () => {
  it("polls while the worker owns the claim", () => {
    for (const state of [
      "RECEIVED",
      "TRIAGED",
      "MATCHED",
      "DOCS_CHECKED",
      "READY",
    ] as const) {
      expect(claimWaitingForWorker(detail(state))).toBe(true);
    }
  });

  it("stops when a person owns the claim", () => {
    for (const state of [
      "DOCS_PENDING",
      "NEEDS_HUMAN",
      "FORM_FILLED",
      "SUBMITTED",
      "CLOSED",
      "DEAD",
      "RETRYING",
    ] as const) {
      expect(claimWaitingForWorker(detail(state))).toBe(false);
    }
  });

  it("polls a coverage-checked claim only while the form is filling", () => {
    expect(
      claimWaitingForWorker(
        detail("COVERAGE_CHECKED", { formStatus: "PENDING" }),
      ),
    ).toBe(true);
    expect(
      claimWaitingForWorker(
        detail("COVERAGE_CHECKED", { formStatus: "NEEDS_INPUT" }),
      ),
    ).toBe(false);
    expect(
      claimWaitingForWorker(
        detail("COVERAGE_CHECKED", { formStatus: "FILLED" }),
      ),
    ).toBe(false);
  });

  it("polls an awaiting approval only while the submission is running", () => {
    expect(
      claimWaitingForWorker(
        detail("AWAITING_APPROVAL", { submissionStatus: "SUBMITTING" }),
      ),
    ).toBe(true);
    expect(
      claimWaitingForWorker(
        detail("AWAITING_APPROVAL", { submissionStatus: "AWAITING_APPROVAL" }),
      ),
    ).toBe(false);
  });

  it("exposes the state-only predicate for the timeline", () => {
    expect(claimStateWaitingForWorker("READY")).toBe(true);
    expect(claimStateWaitingForWorker("COVERAGE_CHECKED")).toBe(false);
    expect(claimStateWaitingForWorker("DOCS_PENDING")).toBe(false);
  });
});
