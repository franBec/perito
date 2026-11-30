import { describe, expect, it } from "vitest";

import { submissionStatusEnum } from "@/db/domain-schema";
import { SUBMISSION_STATUSES } from "@/features/claims/domain/claim-submission";

describe("submission schema contract", () => {
  it("matches the domain submission statuses", () => {
    expect(submissionStatusEnum.enumValues).toEqual([...SUBMISSION_STATUSES]);
  });
});
