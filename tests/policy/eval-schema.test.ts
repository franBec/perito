import { describe, expect, it } from "vitest";

import { claims } from "@/db/domain-schema";
import {
  evalCaseCategoryEnum,
  evalCaseStatusEnum,
  evalResultKindEnum,
  evalRunModeEnum,
  evalRunStatusEnum,
} from "@/db/eval-schema";
import {
  EVAL_CASE_CATEGORIES,
  EVAL_CASE_STATUSES,
  EVAL_RESULT_KINDS,
  EVAL_RUN_MODES,
  EVAL_RUN_STATUSES,
} from "@/features/evals/domain/eval";

describe("eval schema contract", () => {
  it("matches the domain eval enums", () => {
    expect(evalRunStatusEnum.enumValues).toEqual([...EVAL_RUN_STATUSES]);
    expect(evalRunModeEnum.enumValues).toEqual([...EVAL_RUN_MODES]);
    expect(evalCaseStatusEnum.enumValues).toEqual([...EVAL_CASE_STATUSES]);
    expect(evalCaseCategoryEnum.enumValues).toEqual([...EVAL_CASE_CATEGORIES]);
    expect(evalResultKindEnum.enumValues).toEqual([...EVAL_RESULT_KINDS]);
  });

  it("adds the eval flag to claims", () => {
    expect(claims.isEval.name).toBe("is_eval");
    expect(claims.isEval.notNull).toBe(true);
  });
});
