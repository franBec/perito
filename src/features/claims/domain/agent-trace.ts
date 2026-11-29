export const AGENT_RUN_STATUSES = [
  "RUNNING",
  "COMPLETED",
  "ESCALATED",
  "FAILED",
] as const;

export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const AGENT_STEP_STATUSES = ["COMPLETED", "FAILED"] as const;

export type AgentStepStatus = (typeof AGENT_STEP_STATUSES)[number];

export const LLM_CALL_STATUSES = ["COMPLETED", "FAILED"] as const;

export type LlmCallStatus = (typeof LLM_CALL_STATUSES)[number];
