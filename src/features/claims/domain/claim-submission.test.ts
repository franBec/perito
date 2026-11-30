import { describe, expect, it } from "vitest";

import {
  CLAIM_SUBMISSION_STATUSES,
  SUBMISSION_STATUSES,
  canDecideSubmission,
  canRequestSubmission,
  claimSubmitPayloadSchema,
  deriveSubmissionStatus,
  submissionRetryCount,
  submissionStatusLabel,
} from "./claim-submission";

const SHA = "a".repeat(64);

describe("claim submission domain", () => {
  it("defines the submission statuses", () => {
    expect(SUBMISSION_STATUSES).toEqual([
      "PENDING",
      "RETRYING",
      "SUBMITTED",
      "FAILED",
    ]);
  });

  it("defines the card statuses", () => {
    expect(CLAIM_SUBMISSION_STATUSES).toEqual([
      "NONE",
      "READY",
      "AWAITING_APPROVAL",
      "SUBMITTING",
      "SUBMITTED",
      "REJECTED",
      "FAILED",
    ]);
  });

  it("validates the pinned approval payload", () => {
    const parsed = claimSubmitPayloadSchema.safeParse({
      documentId: "document-1",
      storageKey: "claim-1/claim-form.pdf",
      sha256: SHA,
      templateVersion: "atlantica-auto-claim-form/v1",
      fieldCount: 10,
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects a malformed hash", () => {
    const parsed = claimSubmitPayloadSchema.safeParse({
      documentId: "document-1",
      storageKey: "claim-1/claim-form.pdf",
      sha256: "not-a-hash",
      templateVersion: "atlantica-auto-claim-form/v1",
      fieldCount: 10,
    });

    expect(parsed.success).toBe(false);
  });

  it("counts retries after the first attempt", () => {
    expect(submissionRetryCount(0)).toBe(0);
    expect(submissionRetryCount(1)).toBe(0);
    expect(submissionRetryCount(2)).toBe(1);
    expect(submissionRetryCount(3)).toBe(2);
  });

  it("labels statuses", () => {
    expect(submissionStatusLabel("RETRYING")).toBe("Retrying");
  });

  it("only requests from READY and decides from AWAITING_APPROVAL", () => {
    expect(canRequestSubmission("READY")).toBe(true);
    expect(canRequestSubmission("AWAITING_APPROVAL")).toBe(false);
    expect(canDecideSubmission("AWAITING_APPROVAL")).toBe(true);
    expect(canDecideSubmission("SUBMITTED")).toBe(false);
  });
});

describe("deriveSubmissionStatus", () => {
  const base = {
    claimState: "FORM_FILLED" as const,
    approvalStatus: null,
    submissionStatus: null,
    formReady: true,
  };

  it("is READY at FORM_FILLED with a complete form", () => {
    expect(deriveSubmissionStatus(base)).toBe("READY");
  });

  it("is NONE before the form is filled", () => {
    expect(
      deriveSubmissionStatus({ ...base, claimState: "COVERAGE_CHECKED" }),
    ).toBe("NONE");
  });

  it("is NONE when the form is not ready", () => {
    expect(deriveSubmissionStatus({ ...base, formReady: false })).toBe("NONE");
  });

  it("is AWAITING_APPROVAL for a pending approval", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "AWAITING_APPROVAL",
        approvalStatus: "PENDING",
      }),
    ).toBe("AWAITING_APPROVAL");
  });

  it("is SUBMITTING for a pending or retrying submission", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "AWAITING_APPROVAL",
        approvalStatus: "APPROVED",
        submissionStatus: "PENDING",
      }),
    ).toBe("SUBMITTING");
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "AWAITING_APPROVAL",
        approvalStatus: "APPROVED",
        submissionStatus: "RETRYING",
      }),
    ).toBe("SUBMITTING");
  });

  it("is SUBMITTED for a successful submission", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "SUBMITTED",
        approvalStatus: "APPROVED",
        submissionStatus: "SUBMITTED",
      }),
    ).toBe("SUBMITTED");
  });

  it("is FAILED for a terminal submission failure", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "NEEDS_HUMAN",
        approvalStatus: "APPROVED",
        submissionStatus: "FAILED",
      }),
    ).toBe("FAILED");
  });

  it("is REJECTED for a rejected approval", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "NEEDS_HUMAN",
        approvalStatus: "REJECTED",
      }),
    ).toBe("REJECTED");
  });

  it("is SUBMITTING when an approval is approved but no row exists yet", () => {
    expect(
      deriveSubmissionStatus({
        ...base,
        claimState: "AWAITING_APPROVAL",
        approvalStatus: "APPROVED",
      }),
    ).toBe("SUBMITTING");
  });
});
