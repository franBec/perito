import { describe, expect, it } from "vitest";

import {
  APPROVAL_STATUSES,
  OUTBOX_STATUSES,
  approvalStatusLabel,
  canDecideApproval,
  outboxStatusLabel,
  rejectReasonSchema,
} from "./approval";

describe("approval decisions", () => {
  it("only lets a pending approval be decided", () => {
    expect(canDecideApproval("PENDING")).toBe(true);
    expect(canDecideApproval("APPROVED")).toBe(false);
    expect(canDecideApproval("REJECTED")).toBe(false);
  });

  it("labels every status", () => {
    for (const status of APPROVAL_STATUSES) {
      expect(approvalStatusLabel(status).length).toBeGreaterThan(0);
    }

    for (const status of OUTBOX_STATUSES) {
      expect(outboxStatusLabel(status).length).toBeGreaterThan(0);
    }
  });
});

describe("rejectReasonSchema", () => {
  it("requires a non-empty reason", () => {
    expect(rejectReasonSchema.safeParse("").success).toBe(false);
    expect(rejectReasonSchema.safeParse("   ").success).toBe(false);
    expect(rejectReasonSchema.safeParse("Pedido desnecessário.").success).toBe(
      true,
    );
  });

  it("caps the reason length", () => {
    expect(rejectReasonSchema.safeParse("a".repeat(501)).success).toBe(false);
  });
});
