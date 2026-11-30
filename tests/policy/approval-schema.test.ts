import { describe, expect, it } from "vitest";

import { approvalStatusEnum, outboxStatusEnum } from "@/db/domain-schema";
import {
  APPROVAL_STATUSES,
  OUTBOX_STATUSES,
} from "@/features/claims/domain/approval";

describe("approval schema contract", () => {
  it("matches the domain approval statuses", () => {
    expect(approvalStatusEnum.enumValues).toEqual([...APPROVAL_STATUSES]);
  });

  it("matches the domain outbox statuses", () => {
    expect(outboxStatusEnum.enumValues).toEqual([...OUTBOX_STATUSES]);
  });
});
