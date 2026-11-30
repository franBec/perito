import { describe, expect, it } from "vitest";

import {
  coverageClauseRoleEnum,
  coverageVerdictEnum,
  escalationReasonEnum,
  escalationResolutionEnum,
  escalationStatusEnum,
} from "@/db/coverage-schema";
import {
  COVERAGE_CLAUSE_ROLES,
  COVERAGE_VERDICTS,
  ESCALATION_REASONS,
  ESCALATION_STATUSES,
} from "@/features/claims/domain/coverage";
import { ESCALATION_RESOLUTION_ACTIONS } from "@/features/claims/domain/handover";

describe("coverage schema contract", () => {
  it("matches the domain escalation reasons", () => {
    expect(escalationReasonEnum.enumValues).toEqual([...ESCALATION_REASONS]);
  });

  it("matches the domain escalation statuses", () => {
    expect(escalationStatusEnum.enumValues).toEqual([...ESCALATION_STATUSES]);
  });

  it("matches the domain escalation resolutions", () => {
    expect(escalationResolutionEnum.enumValues).toEqual([
      ...ESCALATION_RESOLUTION_ACTIONS,
    ]);
  });

  it("matches the domain coverage verdicts", () => {
    expect(coverageVerdictEnum.enumValues).toEqual([...COVERAGE_VERDICTS]);
  });

  it("matches the domain coverage clause roles", () => {
    expect(coverageClauseRoleEnum.enumValues).toEqual([
      ...COVERAGE_CLAUSE_ROLES,
    ]);
  });
});
