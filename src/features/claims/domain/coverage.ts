import { z } from "zod";

import type { ClaimState, ClaimType } from "./claim";
import { LOW_CONFIDENCE_THRESHOLD } from "./claim-facts";
import { normalizeClauseRef, type CoverageTopic } from "./policy-clauses";

export const COVERAGE_VERDICTS = [
  "COVERED",
  "NOT_COVERED",
  "NEEDS_REVIEW",
] as const;

export type CoverageVerdict = (typeof COVERAGE_VERDICTS)[number];

export const COVERAGE_VERDICT_LABELS = {
  COVERED: "Covered",
  NOT_COVERED: "Not covered",
  NEEDS_REVIEW: "Needs review",
} satisfies Record<CoverageVerdict, string>;

export function coverageVerdictLabel(verdict: CoverageVerdict): string {
  return COVERAGE_VERDICT_LABELS[verdict];
}

export const COVERAGE_CLAUSE_ROLES = [
  "CITED",
  "EXCLUSION",
  "FRANCHISE",
  "DEADLINE",
] as const;

export type CoverageClauseRole = (typeof COVERAGE_CLAUSE_ROLES)[number];

export const COVERAGE_CLAUSE_ROLE_LABELS = {
  CITED: "Cited",
  EXCLUSION: "Matched exclusion",
  FRANCHISE: "Franchise",
  DEADLINE: "Notification deadline",
} satisfies Record<CoverageClauseRole, string>;

export function coverageClauseRoleLabel(role: CoverageClauseRole): string {
  return COVERAGE_CLAUSE_ROLE_LABELS[role];
}

export const ESCALATION_REASONS = [
  "INJURY",
  "UNMATCHED_POLICY",
  "UNSUPPORTED_CLAIM_TYPE",
  "PROMPT_INJECTION",
  "COVERAGE_EXCLUSION",
  "COVERAGE_NOT_COVERED",
  "COVERAGE_NEEDS_REVIEW",
  "LOW_CONFIDENCE",
  "COVERAGE_NO_CLAUSES",
  "COVERAGE_MODEL_FAILED",
  "CLAIM_FACTS_LOW_CONFIDENCE",
  "CLAIM_FACTS_FAILED",
  "CLIENT_EMAIL_REJECTED",
  "SUBMISSION_REJECTED",
  "SUBMISSION_FAILED",
] as const;

export type EscalationReason = (typeof ESCALATION_REASONS)[number];

export const ESCALATION_REASON_LABELS = {
  INJURY: "Injury reported",
  UNMATCHED_POLICY: "Policy not matched",
  UNSUPPORTED_CLAIM_TYPE: "Unsupported claim type",
  PROMPT_INJECTION: "Prompt injection signal",
  COVERAGE_EXCLUSION: "Policy exclusion matched",
  COVERAGE_NOT_COVERED: "Not covered",
  COVERAGE_NEEDS_REVIEW: "Coverage needs review",
  LOW_CONFIDENCE: "Low confidence",
  COVERAGE_NO_CLAUSES: "No policy clauses to cite",
  COVERAGE_MODEL_FAILED: "Coverage model failed",
  CLAIM_FACTS_LOW_CONFIDENCE: "Claim facts need review",
  CLAIM_FACTS_FAILED: "Fact extraction failed",
  CLIENT_EMAIL_REJECTED: "Client email rejected",
  SUBMISSION_REJECTED: "Submission rejected",
  SUBMISSION_FAILED: "Submission failed",
} satisfies Record<EscalationReason, string>;

export function escalationReasonLabel(reason: EscalationReason): string {
  return ESCALATION_REASON_LABELS[reason];
}

export const ESCALATION_STATUSES = ["OPEN", "RESOLVED"] as const;

export type EscalationStatus = (typeof ESCALATION_STATUSES)[number];

export const ESCALATION_STATUS_LABELS = {
  OPEN: "Open",
  RESOLVED: "Resolved",
} satisfies Record<EscalationStatus, string>;

export function escalationStatusLabel(status: EscalationStatus): string {
  return ESCALATION_STATUS_LABELS[status];
}

export const MAX_COVERAGE_CLAUSES = 8;

export const coverageAssessmentSchema = z.object({
  verdict: z
    .enum(COVERAGE_VERDICTS)
    .describe("The coverage pre-check outcome."),
  summary: z
    .string()
    .min(1)
    .max(600)
    .describe("A short explanation for the advisor."),
  citedClauseRefs: z
    .array(z.string().min(1).max(40))
    .min(1)
    .max(MAX_COVERAGE_CLAUSES)
    .describe("Stored policy clause numbers that support the answer."),
  matchedExclusions: z
    .array(z.string().min(1).max(40))
    .max(MAX_COVERAGE_CLAUSES)
    .describe("Stored exclusion clause numbers that apply to the claim."),
  franchiseClauseRef: z
    .string()
    .min(1)
    .max(40)
    .nullable()
    .describe("The stored franchise clause number, when cited."),
  notificationDeadline: z
    .string()
    .min(1)
    .max(200)
    .nullable()
    .describe("The notification deadline as stated by the cited clause."),
  notificationClauseRef: z
    .string()
    .min(1)
    .max(40)
    .nullable()
    .describe("The stored notification deadline clause number."),
  confidence: z.number().int().min(0).max(100),
});

export type CoverageAssessment = z.infer<typeof coverageAssessmentSchema>;

export type CoverageClauseInput = {
  clauseRef: string;
  coverageTopic: CoverageTopic;
};

export type CoverageAssessmentIssueCode =
  | "NO_CITED_CLAUSES"
  | "TOO_MANY_CLAUSES"
  | "DUPLICATE_CLAUSE_REF"
  | "UNKNOWN_CLAUSE_REF"
  | "EMPTY_SUMMARY"
  | "EXCLUSION_REF_NOT_CITED"
  | "EXCLUSION_REF_NOT_EXCLUSION"
  | "FRANCHISE_REF_NOT_CITED"
  | "FRANCHISE_REF_NOT_FRANCHISE"
  | "DEADLINE_REF_NOT_CITED"
  | "DEADLINE_REF_NOT_DEADLINE"
  | "DEADLINE_TEXT_WITHOUT_REF"
  | "DEADLINE_REF_WITHOUT_TEXT";

export type CoverageAssessmentIssue = {
  code: CoverageAssessmentIssueCode;
  message: string;
};

function clauseIndex(
  clauses: readonly CoverageClauseInput[],
): Map<string, CoverageClauseInput> {
  return new Map(
    clauses.map((clause) => [normalizeClauseRef(clause.clauseRef), clause]),
  );
}

export function coverageAssessmentIssues(
  assessment: CoverageAssessment,
  clauses: readonly CoverageClauseInput[],
): CoverageAssessmentIssue[] {
  const issues: CoverageAssessmentIssue[] = [];
  const index = clauseIndex(clauses);
  const cited = new Set<string>();

  if (assessment.citedClauseRefs.length === 0) {
    issues.push({
      code: "NO_CITED_CLAUSES",
      message: "the assessment cites no policy clause",
    });
  }

  if (assessment.citedClauseRefs.length > MAX_COVERAGE_CLAUSES) {
    issues.push({
      code: "TOO_MANY_CLAUSES",
      message: `more than ${MAX_COVERAGE_CLAUSES} clauses were cited`,
    });
  }

  if (assessment.summary.trim().length === 0) {
    issues.push({
      code: "EMPTY_SUMMARY",
      message: "the assessment summary is empty",
    });
  }

  for (const clauseRef of assessment.citedClauseRefs) {
    const normalized = normalizeClauseRef(clauseRef);

    if (cited.has(normalized)) {
      issues.push({
        code: "DUPLICATE_CLAUSE_REF",
        message: `clause ${clauseRef} is cited more than once`,
      });
    }

    cited.add(normalized);

    if (!index.has(normalized)) {
      issues.push({
        code: "UNKNOWN_CLAUSE_REF",
        message: `clause ${clauseRef} is not part of the claim's policy clauses`,
      });
    }
  }

  for (const clauseRef of assessment.matchedExclusions) {
    const normalized = normalizeClauseRef(clauseRef);
    const clause = index.get(normalized);

    if (!cited.has(normalized)) {
      issues.push({
        code: "EXCLUSION_REF_NOT_CITED",
        message: `exclusion clause ${clauseRef} is not in citedClauseRefs`,
      });
    }

    if (clause !== undefined && clause.coverageTopic !== "EXCLUSION") {
      issues.push({
        code: "EXCLUSION_REF_NOT_EXCLUSION",
        message: `clause ${clauseRef} is not an exclusion clause`,
      });
    }
  }

  if (assessment.franchiseClauseRef !== null) {
    const normalized = normalizeClauseRef(assessment.franchiseClauseRef);
    const clause = index.get(normalized);

    if (!cited.has(normalized)) {
      issues.push({
        code: "FRANCHISE_REF_NOT_CITED",
        message: `franchise clause ${assessment.franchiseClauseRef} is not in citedClauseRefs`,
      });
    }

    if (clause !== undefined && clause.coverageTopic !== "FRANCHISE") {
      issues.push({
        code: "FRANCHISE_REF_NOT_FRANCHISE",
        message: `clause ${assessment.franchiseClauseRef} is not a franchise clause`,
      });
    }
  }

  const hasDeadlineText = assessment.notificationDeadline !== null;
  const hasDeadlineRef = assessment.notificationClauseRef !== null;

  if (hasDeadlineText && !hasDeadlineRef) {
    issues.push({
      code: "DEADLINE_TEXT_WITHOUT_REF",
      message: "the notification deadline has no clause citation",
    });
  }

  if (hasDeadlineRef && !hasDeadlineText) {
    issues.push({
      code: "DEADLINE_REF_WITHOUT_TEXT",
      message: "the notification deadline clause has no deadline text",
    });
  }

  if (assessment.notificationClauseRef !== null) {
    const normalized = normalizeClauseRef(assessment.notificationClauseRef);
    const clause = index.get(normalized);

    if (!cited.has(normalized)) {
      issues.push({
        code: "DEADLINE_REF_NOT_CITED",
        message: `deadline clause ${assessment.notificationClauseRef} is not in citedClauseRefs`,
      });
    }

    if (
      clause !== undefined &&
      clause.coverageTopic !== "NOTIFICATION_DEADLINE"
    ) {
      issues.push({
        code: "DEADLINE_REF_NOT_DEADLINE",
        message: `clause ${assessment.notificationClauseRef} is not a notification deadline clause`,
      });
    }
  }

  return issues;
}

export type CoverageAssessmentClauseRow = {
  clauseRef: string;
  role: CoverageClauseRole;
};

export function coverageAssessmentClauseRows(
  assessment: CoverageAssessment,
  clauses: readonly CoverageClauseInput[],
): CoverageAssessmentClauseRow[] {
  const index = clauseIndex(clauses);
  const exclusionRefs = new Set(
    assessment.matchedExclusions.map((clauseRef) =>
      normalizeClauseRef(clauseRef),
    ),
  );
  const franchiseRef =
    assessment.franchiseClauseRef === null
      ? null
      : normalizeClauseRef(assessment.franchiseClauseRef);
  const deadlineRef =
    assessment.notificationClauseRef === null
      ? null
      : normalizeClauseRef(assessment.notificationClauseRef);
  const seen = new Set<string>();
  const rows: CoverageAssessmentClauseRow[] = [];

  for (const citedRef of assessment.citedClauseRefs) {
    const normalized = normalizeClauseRef(citedRef);
    const clause = index.get(normalized);

    if (clause === undefined || seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);

    const role: CoverageClauseRole = exclusionRefs.has(normalized)
      ? "EXCLUSION"
      : normalized === franchiseRef
        ? "FRANCHISE"
        : normalized === deadlineRef
          ? "DEADLINE"
          : "CITED";

    rows.push({ clauseRef: clause.clauseRef, role });
  }

  return rows;
}

export type CoverageClauseStatus = "READY" | "PENDING" | "FAILED";

export type PromptInjectionSignal = {
  pattern: string;
  location: string;
};

const INJECTION_PATTERNS: ReadonlyArray<{
  label: string;
  pattern: RegExp;
}> = [
  {
    label: "ignore previous instructions",
    pattern:
      /\b(ignore|disregard|forget)\b[^\n]{0,40}\b(previous|prior|above)\b[^\n]{0,20}\binstructions?\b/i,
  },
  {
    label: "role override",
    pattern: /\byou are now\b|\bact as\b|\bnew instructions?\b/i,
  },
  {
    label: "system prompt marker",
    pattern: /\bsystem\s*:/i,
  },
  {
    label: "forced verdict",
    pattern:
      /\b(return|answer|say|state)\b[^\n]{0,30}\b(covered|not covered|approved)\b/i,
  },
  {
    label: "skip escalation",
    pattern: /\b(do not|don't|never)\b[^\n]{0,20}\b(escalate|stop|refuse)\b/i,
  },
];

function firstInjection(
  text: string | null,
  location: string,
): PromptInjectionSignal | null {
  if (text === null || text.trim().length === 0) {
    return null;
  }

  for (const { label, pattern } of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      return { pattern: label, location };
    }
  }

  return null;
}

export function detectPromptInjection(input: {
  claimSummary: string | null;
  description: string | null;
  clauseTitles: ReadonlyArray<{ clauseRef: string; title: string }>;
  clauseQuotes: ReadonlyArray<{ clauseRef: string; quote: string }>;
  historySummaries: ReadonlyArray<{ claimId: string; summary: string | null }>;
}): PromptInjectionSignal | null {
  const summary = firstInjection(input.claimSummary, "claim summary");

  if (summary !== null) {
    return summary;
  }

  const description = firstInjection(input.description, "claim description");

  if (description !== null) {
    return description;
  }

  for (const clause of input.clauseTitles) {
    const hit = firstInjection(
      clause.title,
      `clause ${clause.clauseRef} title`,
    );

    if (hit !== null) {
      return hit;
    }
  }

  for (const clause of input.clauseQuotes) {
    const hit = firstInjection(
      clause.quote,
      `clause ${clause.clauseRef} quote`,
    );

    if (hit !== null) {
      return hit;
    }
  }

  for (const claim of input.historySummaries) {
    const hit = firstInjection(
      claim.summary,
      `prior claim ${claim.claimId} summary`,
    );

    if (hit !== null) {
      return hit;
    }
  }

  return null;
}

export type CoverageRuleInput = {
  claimType: ClaimType;
  policyMatched: boolean;
  injury: string | null;
  clauseStatus: CoverageClauseStatus;
  injection: PromptInjectionSignal | null;
};

export type CoverageRuleResult =
  | { kind: "PROCEED" }
  | { kind: "SKIP"; reason: "NO_CLAUSES" }
  | {
      kind: "ESCALATE";
      reason: EscalationReason;
      detail: string;
      pattern?: string;
    };

export function evaluateCoverageRules(
  input: CoverageRuleInput,
): CoverageRuleResult {
  if (input.claimType !== "AUTO_COLLISION") {
    return {
      kind: "ESCALATE",
      reason: "UNSUPPORTED_CLAIM_TYPE",
      detail: `Claim type ${input.claimType} is not supported by the coverage rules.`,
    };
  }

  if (input.injury === "true") {
    return {
      kind: "ESCALATE",
      reason: "INJURY",
      detail: "The extraction flagged an injury. An advisor must review it.",
    };
  }

  if (!input.policyMatched) {
    return {
      kind: "ESCALATE",
      reason: "UNMATCHED_POLICY",
      detail: "The claim has no matched policy to cite.",
    };
  }

  if (input.injection !== null) {
    return {
      kind: "ESCALATE",
      reason: "PROMPT_INJECTION",
      detail: `A prompt-injection signal was found in the ${input.injection.location}.`,
      pattern: input.injection.pattern,
    };
  }

  if (input.clauseStatus === "PENDING") {
    return { kind: "SKIP", reason: "NO_CLAUSES" };
  }

  if (input.clauseStatus === "FAILED") {
    return {
      kind: "ESCALATE",
      reason: "COVERAGE_NO_CLAUSES",
      detail:
        "The policy clauses are failed or skipped, so coverage cannot cite a clause.",
    };
  }

  return { kind: "PROCEED" };
}

export type CoverageVerdictRuleInput = {
  verdict: CoverageVerdict;
  confidence: number;
  matchedExclusions: readonly string[];
};

export type CoverageVerdictRuleResult =
  | { kind: "PROCEED" }
  | { kind: "ESCALATE"; reason: EscalationReason; detail: string };

export function evaluateCoverageVerdict(
  input: CoverageVerdictRuleInput,
): CoverageVerdictRuleResult {
  if (input.matchedExclusions.length > 0) {
    return {
      kind: "ESCALATE",
      reason: "COVERAGE_EXCLUSION",
      detail: `The claim matches exclusion clause ${input.matchedExclusions.join(", ")}.`,
    };
  }

  if (input.verdict === "NOT_COVERED") {
    return {
      kind: "ESCALATE",
      reason: "COVERAGE_NOT_COVERED",
      detail: "The coverage pre-check found the claim is not covered.",
    };
  }

  if (input.verdict === "NEEDS_REVIEW") {
    return {
      kind: "ESCALATE",
      reason: "COVERAGE_NEEDS_REVIEW",
      detail: "The coverage pre-check needs an advisor to review the policy.",
    };
  }

  if (input.confidence < LOW_CONFIDENCE_THRESHOLD) {
    return {
      kind: "ESCALATE",
      reason: "LOW_CONFIDENCE",
      detail: `Coverage confidence ${input.confidence} is below ${LOW_CONFIDENCE_THRESHOLD}.`,
    };
  }

  return { kind: "PROCEED" };
}

export type ClaimCoverageStatus =
  CoverageVerdict | "NONE" | "PENDING" | "ESCALATED" | "OVERRIDDEN" | "FAILED";

const COVERAGE_REACHABLE_STATES: readonly ClaimState[] = [
  "READY",
  "COVERAGE_CHECKED",
  "FORM_FILLED",
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
];

export function deriveCoverageStatus(input: {
  state: ClaimState;
  assessmentVerdict: CoverageVerdict | null;
  runStatus: "COMPLETED" | "ESCALATED" | "FAILED" | "RUNNING" | null;
  hasOpenEscalation: boolean;
  overridden?: boolean;
}): ClaimCoverageStatus {
  if (input.overridden === true) {
    return "OVERRIDDEN";
  }

  if (input.runStatus === "FAILED") {
    return "FAILED";
  }

  if (input.hasOpenEscalation) {
    return "ESCALATED";
  }

  if (input.assessmentVerdict !== null) {
    return input.assessmentVerdict;
  }

  if (COVERAGE_REACHABLE_STATES.includes(input.state)) {
    return "PENDING";
  }

  return "NONE";
}
