import { describe, expect, it } from "vitest";

import {
  approvalStatusEnum,
  approvalTypeEnum,
  outboxStatusEnum,
} from "@/db/domain-schema";
import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  OUTBOX_STATUSES,
} from "@/features/claims/domain/approval";

describe("approval schema contract", () => {
  it("matches the domain approval types", () => {
    expect(approvalTypeEnum.enumValues).toEqual([...APPROVAL_TYPES]);
  });

  it("matches the domain approval statuses", () => {
    expect(approvalStatusEnum.enumValues).toEqual([...APPROVAL_STATUSES]);
  });

  it("matches the domain outbox statuses", () => {
    expect(outboxStatusEnum.enumValues).toEqual([...OUTBOX_STATUSES]);
  });
});
