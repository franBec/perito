export const CLAIM_STATES = [
  "RECEIVED",
  "TRIAGED",
  "MATCHED",
  "DOCS_CHECKED",
  "DOCS_PENDING",
  "READY",
  "COVERAGE_CHECKED",
  "FORM_FILLED",
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
  "NEEDS_HUMAN",
  "RETRYING",
  "DEAD",
] as const;

export type ClaimState = (typeof CLAIM_STATES)[number];

export const CLAIM_STATE_LABELS = {
  RECEIVED: "Received",
  TRIAGED: "Triaged",
  MATCHED: "Matched",
  DOCS_CHECKED: "Documents checked",
  DOCS_PENDING: "Documents pending",
  READY: "Ready",
  COVERAGE_CHECKED: "Coverage checked",
  FORM_FILLED: "Form filled",
  AWAITING_APPROVAL: "Awaiting approval",
  SUBMITTED: "Submitted",
  CLOSED: "Closed",
  NEEDS_HUMAN: "Needs human review",
  RETRYING: "Retrying",
  DEAD: "Dead",
} satisfies Record<ClaimState, string>;

export function claimStateLabel(state: ClaimState): string {
  return CLAIM_STATE_LABELS[state];
}

export const CLAIM_TYPES = ["AUTO_COLLISION", "OTHER"] as const;

export type ClaimType = (typeof CLAIM_TYPES)[number];
