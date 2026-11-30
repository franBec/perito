export const AGENT_RUN_STATUSES = [
  "RUNNING",
  "COMPLETED",
  "ESCALATED",
  "FAILED",
] as const;

export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const AGENT_RUN_KINDS = [
  "CLAIM_FACTS",
  "POLICY_CLAUSES",
  "COVERAGE",
] as const;

export type AgentRunKind = (typeof AGENT_RUN_KINDS)[number];

export const AGENT_RUN_KIND_LABELS = {
  CLAIM_FACTS: "Claim facts",
  POLICY_CLAUSES: "Policy clauses",
  COVERAGE: "Coverage",
} satisfies Record<AgentRunKind, string>;

export function agentRunKindLabel(kind: AgentRunKind): string {
  return AGENT_RUN_KIND_LABELS[kind];
}

export const AGENT_STEP_STATUSES = ["COMPLETED", "FAILED"] as const;

export type AgentStepStatus = (typeof AGENT_STEP_STATUSES)[number];

export const LLM_CALL_STATUSES = ["COMPLETED", "FAILED"] as const;

export type LlmCallStatus = (typeof LLM_CALL_STATUSES)[number];
