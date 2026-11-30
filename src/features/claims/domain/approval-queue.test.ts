import { describe, expect, it } from "vitest";

import {
  APPROVAL_QUEUE_SLA_HOURS,
  APPROVAL_TYPE_LABELS,
  approvalQueueSlaHours,
  approvalQueueStale,
  approvalTypeLabel,
} from "./approval-queue";

describe("approval queue", () => {
  it("expects the email gate in DOCS_PENDING and the submission gate in AWAITING_APPROVAL", () => {
    expect(
      approvalQueueStale({ type: "EMAIL_SEND", claimState: "DOCS_PENDING" }),
    ).toBe(false);
    expect(
      approvalQueueStale({ type: "EMAIL_SEND", claimState: "NEEDS_HUMAN" }),
    ).toBe(true);
    expect(
      approvalQueueStale({
        type: "CLAIM_SUBMIT",
        claimState: "AWAITING_APPROVAL",
      }),
    ).toBe(false);
    expect(
      approvalQueueStale({ type: "CLAIM_SUBMIT", claimState: "FORM_FILLED" }),
    ).toBe(true);
  });

  it("labels the approval types and their SLA", () => {
    expect(approvalTypeLabel("EMAIL_SEND")).toBe(
      APPROVAL_TYPE_LABELS.EMAIL_SEND,
    );
    expect(approvalTypeLabel("CLAIM_SUBMIT")).toBe(
      APPROVAL_TYPE_LABELS.CLAIM_SUBMIT,
    );
    expect(approvalQueueSlaHours("EMAIL_SEND")).toBe(
      APPROVAL_QUEUE_SLA_HOURS.EMAIL_SEND,
    );
    expect(approvalQueueSlaHours("CLAIM_SUBMIT")).toBe(2);
  });
});
