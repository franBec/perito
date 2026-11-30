import type { ClaimState } from "./claim";
import { type EscalationReason } from "./coverage";

export const ESCALATION_RESOLUTION_ACTIONS = [
  "RERUN_FACTS",
  "ASSIGN_POLICY",
  "RERUN_COVERAGE",
  "OVERRIDE_COVERAGE",
  "REDRAFT_EMAIL",
  "REVISE_SUBMISSION",
  "CLOSE",
] as const;

export type EscalationResolutionAction =
  (typeof ESCALATION_RESOLUTION_ACTIONS)[number];

export const ESCALATION_RESOLUTION_ACTION_LABELS = {
  RERUN_FACTS: "Re-run fact extraction",
  ASSIGN_POLICY: "Assign a policy and resume",
  RERUN_COVERAGE: "Re-run the coverage pre-check",
  OVERRIDE_COVERAGE: "Record an advisor decision and continue",
  REDRAFT_EMAIL: "Draft a new client email",
  REVISE_SUBMISSION: "Revise the form and request submission again",
  CLOSE: "Close the case",
} satisfies Record<EscalationResolutionAction, string>;

export function escalationResolutionActionLabel(
  action: EscalationResolutionAction,
): string {
  return ESCALATION_RESOLUTION_ACTION_LABELS[action];
}

export const HANDOVER_SLA_HOURS = {
  INJURY: 1,
  UNSUPPORTED_CLAIM_TYPE: 4,
  UNMATCHED_POLICY: 4,
  PROMPT_INJECTION: 2,
  COVERAGE_EXCLUSION: 8,
  COVERAGE_NOT_COVERED: 8,
  COVERAGE_NEEDS_REVIEW: 8,
  LOW_CONFIDENCE: 8,
  COVERAGE_NO_CLAUSES: 8,
  COVERAGE_MODEL_FAILED: 8,
  CLAIM_FACTS_LOW_CONFIDENCE: 8,
  CLAIM_FACTS_FAILED: 8,
  CLIENT_EMAIL_REJECTED: 4,
  SUBMISSION_REJECTED: 2,
  SUBMISSION_FAILED: 2,
} satisfies Record<EscalationReason, number>;

export const HANDOVER_RECOMMENDED_ACTIONS = {
  INJURY:
    "Refer the claim to the injury team. Perito does not decide injury claims.",
  UNSUPPORTED_CLAIM_TYPE:
    "Review the claim outside Perito. This claim type is not supported yet.",
  UNMATCHED_POLICY:
    "Find the policy that covers this vehicle, assign it, and resume.",
  PROMPT_INJECTION:
    "Read the flagged document. If it is client text and not an instruction, record your decision and continue.",
  COVERAGE_EXCLUSION:
    "Check the cited exclusion clause. Override only if you disagree with the pre-check.",
  COVERAGE_NOT_COVERED:
    "Read the cited clauses. Override only if you disagree with the pre-check.",
  COVERAGE_NEEDS_REVIEW:
    "Review the policy and the facts, then record your coverage decision.",
  LOW_CONFIDENCE:
    "Check the cited clauses against the facts. Override only if you agree with coverage.",
  COVERAGE_NO_CLAUSES:
    "Check that the policy PDF is readable, then re-run the coverage pre-check.",
  COVERAGE_MODEL_FAILED:
    "Re-run the coverage pre-check. If it fails again, review the policy by hand.",
  CLAIM_FACTS_LOW_CONFIDENCE:
    "Check the document pages, then re-run fact extraction or close the case.",
  CLAIM_FACTS_FAILED:
    "Check that every PDF has readable text, then re-run fact extraction.",
  CLIENT_EMAIL_REJECTED:
    "Draft a new client email, or close the case and contact the client yourself.",
  SUBMISSION_REJECTED:
    "Correct the claim form, then request submission approval again.",
  SUBMISSION_FAILED:
    "Check the insurer error, correct the form, then request approval again.",
} satisfies Record<EscalationReason, string>;

export function handoverRecommendedAction(reason: EscalationReason): string {
  return HANDOVER_RECOMMENDED_ACTIONS[reason];
}

export function handoverSlaHours(reason: EscalationReason): number {
  return HANDOVER_SLA_HOURS[reason];
}

const COVERAGE_VERDICT_ACTIONS: readonly EscalationResolutionAction[] = [
  "OVERRIDE_COVERAGE",
  "CLOSE",
];

export const HANDOVER_ACTIONS: Record<
  EscalationReason,
  readonly EscalationResolutionAction[]
> = {
  INJURY: ["CLOSE"],
  UNSUPPORTED_CLAIM_TYPE: ["CLOSE"],
  UNMATCHED_POLICY: ["ASSIGN_POLICY", "CLOSE"],
  PROMPT_INJECTION: COVERAGE_VERDICT_ACTIONS,
  COVERAGE_EXCLUSION: COVERAGE_VERDICT_ACTIONS,
  COVERAGE_NOT_COVERED: COVERAGE_VERDICT_ACTIONS,
  COVERAGE_NEEDS_REVIEW: COVERAGE_VERDICT_ACTIONS,
  LOW_CONFIDENCE: COVERAGE_VERDICT_ACTIONS,
  COVERAGE_NO_CLAUSES: ["RERUN_COVERAGE", "CLOSE"],
  COVERAGE_MODEL_FAILED: ["RERUN_COVERAGE", "CLOSE"],
  CLAIM_FACTS_LOW_CONFIDENCE: ["RERUN_FACTS", "CLOSE"],
  CLAIM_FACTS_FAILED: ["RERUN_FACTS", "CLOSE"],
  CLIENT_EMAIL_REJECTED: ["REDRAFT_EMAIL", "CLOSE"],
  SUBMISSION_REJECTED: ["REVISE_SUBMISSION", "CLOSE"],
  SUBMISSION_FAILED: ["REVISE_SUBMISSION", "CLOSE"],
};

export function handoverActions(
  reason: EscalationReason,
): readonly EscalationResolutionAction[] {
  return HANDOVER_ACTIONS[reason];
}

export function canResolveEscalation(
  reason: EscalationReason,
  action: EscalationResolutionAction,
): boolean {
  return HANDOVER_ACTIONS[reason].includes(action);
}

export type HandoverFollowUpStep =
  | "extract-claim-facts"
  | "extract-policy-clauses"
  | "check-documents"
  | "assess-coverage"
  | "fill-claim-form"
  | "draft-client-email";

export type HandoverFollowUpPlan = {
  step: HandoverFollowUpStep;
  idempotencyKey: string;
};

export type HandoverResumePlan = {
  target: ClaimState;
  followUpJobs: HandoverFollowUpPlan[];
  overridesCoverage: boolean;
};

function resumeKey(
  step: HandoverFollowUpStep,
  claimId: string,
  escalationId: string,
): string {
  return `${step}:${claimId}:resume:${escalationId}`;
}

/**
 * The only place that decides where a claim resumes. The state machine still
 * checks the generic edge, and the repository checks this plan again inside the
 * transaction. A reason and an action that are not paired here cannot resume.
 */
export function resumePlan(input: {
  reason: EscalationReason;
  action: EscalationResolutionAction;
  claimId: string;
  escalationId: string;
}): HandoverResumePlan | null {
  if (!canResolveEscalation(input.reason, input.action)) {
    return null;
  }

  const job = (step: HandoverFollowUpStep): HandoverFollowUpPlan => ({
    step,
    idempotencyKey: resumeKey(step, input.claimId, input.escalationId),
  });

  switch (input.action) {
    case "RERUN_FACTS":
      return {
        target: "RECEIVED",
        followUpJobs: [job("extract-claim-facts")],
        overridesCoverage: false,
      };
    case "ASSIGN_POLICY":
      return {
        target: "MATCHED",
        followUpJobs: [job("extract-policy-clauses"), job("check-documents")],
        overridesCoverage: false,
      };
    case "RERUN_COVERAGE":
      return {
        target: "READY",
        followUpJobs: [job("assess-coverage")],
        overridesCoverage: false,
      };
    case "OVERRIDE_COVERAGE":
      return {
        target: "COVERAGE_CHECKED",
        followUpJobs: [job("fill-claim-form")],
        overridesCoverage: true,
      };
    case "REDRAFT_EMAIL":
      return {
        target: "DOCS_PENDING",
        followUpJobs: [job("draft-client-email")],
        overridesCoverage: false,
      };
    case "REVISE_SUBMISSION":
      // The advisor edits or regenerates the existing form from the claim
      // card. Do not enqueue a refill: it would change the PDF after the
      // advisor pins a new approval and fail the submission hash check.
      return {
        target: "FORM_FILLED",
        followUpJobs: [],
        overridesCoverage: false,
      };
    case "CLOSE":
      return {
        target: "DEAD",
        followUpJobs: [],
        overridesCoverage: false,
      };
  }
}

export type SlaState = "OK" | "DUE_SOON" | "BREACHED";

export function minutesSince(createdAt: Date, now: Date): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - createdAt.getTime()) / 60_000),
  );
}

export function slaStateFor(ageMinutes: number, slaHours: number): SlaState {
  const slaMinutes = Math.max(1, slaHours * 60);

  if (ageMinutes > slaMinutes) {
    return "BREACHED";
  }

  if (ageMinutes >= slaMinutes * 0.75) {
    return "DUE_SOON";
  }

  return "OK";
}

export function ageLabel(ageMinutes: number): string {
  if (ageMinutes < 60) {
    return `${ageMinutes}m`;
  }

  if (ageMinutes < 60 * 24) {
    return `${Math.floor(ageMinutes / 60)}h`;
  }

  return `${Math.floor(ageMinutes / (60 * 24))}d`;
}

export const RESOLUTION_NOTE_MIN_LENGTH = 3;
export const RESOLUTION_NOTE_MAX_LENGTH = 500;
