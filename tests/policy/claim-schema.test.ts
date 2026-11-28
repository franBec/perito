import { describe, expect, it } from "vitest";

import { claimStateEnum, claimTypeEnum } from "@/db/domain-schema";
import { CLAIM_STATES, CLAIM_TYPES } from "@/features/claims/domain/claim";

describe("claim schema contract", () => {
  it("matches the domain claim states", () => {
    expect(claimStateEnum.enumValues).toEqual([...CLAIM_STATES]);
  });

  it("matches the domain claim types", () => {
    expect(claimTypeEnum.enumValues).toEqual([...CLAIM_TYPES]);
  });
});
