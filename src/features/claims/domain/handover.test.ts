import { describe, expect, it } from "vitest";

import { ESCALATION_REASONS, type EscalationReason } from "./coverage";
import {
  ESCALATION_RESOLUTION_ACTIONS,
  HANDOVER_ACTIONS,
  HANDOVER_RECOMMENDED_ACTIONS,
  HANDOVER_SLA_HOURS,
  ageLabel,
  canResolveEscalation,
  escalationResolutionActionLabel,
  handoverActions,
  handoverRecommendedAction,
  handoverSlaHours,
  minutesSince,
  resumePlan,
  slaStateFor,
} from "./handover";

const CLAIM_ID = "claim-1";
const ESCALATION_ID = "escalation-1";

function plan(
  reason: EscalationReason,
  action: Parameters<typeof resumePlan>[0]["action"],
) {
  return resumePlan({
    reason,
    action,
    claimId: CLAIM_ID,
    escalationId: ESCALATION_ID,
  });
}

describe("handover playbook", () => {
  it("covers every escalation reason", () => {
    for (const reason of ESCALATION_REASONS) {
      expect(HANDOVER_ACTIONS[reason].length).toBeGreaterThan(0);
      expect(HANDOVER_RECOMMENDED_ACTIONS[reason].length).toBeGreaterThan(10);
      expect(HANDOVER_SLA_HOURS[reason]).toBeGreaterThan(0);
      expect(handoverActions(reason)).toEqual(HANDOVER_ACTIONS[reason]);
      expect(handoverRecommendedAction(reason)).toBe(
        HANDOVER_RECOMMENDED_ACTIONS[reason],
      );
      expect(handoverSlaHours(reason)).toBe(HANDOVER_SLA_HOURS[reason]);
    }
  });

  it("closes injury cases without an override", () => {
    expect(handoverActions("INJURY")).toEqual(["CLOSE"]);
    expect(handoverActions("UNSUPPORTED_CLAIM_TYPE")).toEqual(["CLOSE"]);
    expect(canResolveEscalation("INJURY", "OVERRIDE_COVERAGE")).toBe(false);
  });

  it("lets an advisor override a coverage verdict but not an injury", () => {
    expect(
      canResolveEscalation("COVERAGE_EXCLUSION", "OVERRIDE_COVERAGE"),
    ).toBe(true);
    expect(canResolveEscalation("PROMPT_INJECTION", "OVERRIDE_COVERAGE")).toBe(
      true,
    );
    expect(canResolveEscalation("COVERAGE_NOT_COVERED", "CLOSE")).toBe(true);
  });

  it("labels every resolution action", () => {
    for (const action of ESCALATION_RESOLUTION_ACTIONS) {
      expect(escalationResolutionActionLabel(action).length).toBeGreaterThan(3);
    }
  });
});

describe("resume plan", () => {
  it("re-runs facts from RECEIVED with a resume key", () => {
    const result = plan("CLAIM_FACTS_LOW_CONFIDENCE", "RERUN_FACTS");

    expect(result).toEqual({
      target: "RECEIVED",
      overridesCoverage: false,
      followUpJobs: [
        {
          step: "extract-claim-facts",
          idempotencyKey: `extract-claim-facts:${CLAIM_ID}:resume:${ESCALATION_ID}`,
        },
      ],
    });
  });

  it("assigns a policy into MATCHED and re-runs clauses plus checklist", () => {
    const result = plan("UNMATCHED_POLICY", "ASSIGN_POLICY");

    expect(result?.target).toBe("MATCHED");
    expect(result?.followUpJobs.map((job) => job.step)).toEqual([
      "extract-policy-clauses",
      "check-documents",
    ]);
    expect(
      result?.followUpJobs.every((job) =>
        job.idempotencyKey.endsWith(`:resume:${ESCALATION_ID}`),
      ),
    ).toBe(true);
  });

  it("re-runs coverage from READY", () => {
    expect(plan("COVERAGE_MODEL_FAILED", "RERUN_COVERAGE")).toEqual({
      target: "READY",
      overridesCoverage: false,
      followUpJobs: [
        {
          step: "assess-coverage",
          idempotencyKey: `assess-coverage:${CLAIM_ID}:resume:${ESCALATION_ID}`,
        },
      ],
    });
  });

  it("overrides coverage into COVERAGE_CHECKED and fills the form", () => {
    const result = plan("COVERAGE_EXCLUSION", "OVERRIDE_COVERAGE");

    expect(result?.target).toBe("COVERAGE_CHECKED");
    expect(result?.overridesCoverage).toBe(true);
    expect(result?.followUpJobs).toEqual([
      {
        step: "fill-claim-form",
        idempotencyKey: `fill-claim-form:${CLAIM_ID}:resume:${ESCALATION_ID}`,
      },
    ]);
  });

  it("redrafts the email in DOCS_PENDING and moves a failed submission to FORM_FILLED without a refill", () => {
    expect(plan("CLIENT_EMAIL_REJECTED", "REDRAFT_EMAIL")?.target).toBe(
      "DOCS_PENDING",
    );

    const submission = plan("SUBMISSION_FAILED", "REVISE_SUBMISSION");

    expect(submission?.target).toBe("FORM_FILLED");
    expect(submission?.followUpJobs).toEqual([]);
  });

  it("closes into DEAD with no job", () => {
    expect(plan("INJURY", "CLOSE")).toEqual({
      target: "DEAD",
      overridesCoverage: false,
      followUpJobs: [],
    });
  });

  it("refuses a pair the playbook does not allow", () => {
    expect(plan("INJURY", "OVERRIDE_COVERAGE")).toBeNull();
    expect(plan("UNMATCHED_POLICY", "RERUN_COVERAGE")).toBeNull();
    expect(plan("COVERAGE_EXCLUSION", "REDRAFT_EMAIL")).toBeNull();
  });
});

describe("handover age and SLA", () => {
  const now = new Date("2026-11-30T12:00:00.000Z");

  it("computes whole minutes and never goes negative", () => {
    expect(minutesSince(new Date("2026-11-30T11:30:00.000Z"), now)).toBe(30);
    expect(minutesSince(new Date("2026-11-30T12:30:00.000Z"), now)).toBe(0);
  });

  it("buckets the SLA", () => {
    expect(slaStateFor(0, 4)).toBe("OK");
    expect(slaStateFor(179, 4)).toBe("OK");
    expect(slaStateFor(180, 4)).toBe("DUE_SOON");
    expect(slaStateFor(240, 4)).toBe("DUE_SOON");
    expect(slaStateFor(241, 4)).toBe("BREACHED");
  });

  it("formats a short age", () => {
    expect(ageLabel(5)).toBe("5m");
    expect(ageLabel(65)).toBe("1h");
    expect(ageLabel(60 * 26)).toBe("1d");
  });
});
