import type { ClaimState } from "./claim";

const MAIN_PATH: Partial<Record<ClaimState, readonly ClaimState[]>> = {
  RECEIVED: ["TRIAGED"],
  TRIAGED: ["MATCHED"],
  MATCHED: ["DOCS_CHECKED"],
  DOCS_CHECKED: ["DOCS_PENDING", "READY"],
  DOCS_PENDING: ["READY"],
  READY: ["COVERAGE_CHECKED"],
  COVERAGE_CHECKED: ["FORM_FILLED"],
  FORM_FILLED: ["AWAITING_APPROVAL"],
  AWAITING_APPROVAL: ["SUBMITTED"],
  SUBMITTED: ["CLOSED"],
  // The resume edges. Each one is reachable only through resolveEscalation,
  // which also checks the escalation reason against the handover playbook.
  NEEDS_HUMAN: [
    "RECEIVED",
    "MATCHED",
    "DOCS_PENDING",
    "READY",
    "COVERAGE_CHECKED",
    "FORM_FILLED",
  ],
};

const TERMINAL_STATES: readonly ClaimState[] = ["CLOSED", "DEAD"];

const NON_TERMINAL_SIDE_EDGES: readonly ClaimState[] = ["NEEDS_HUMAN", "DEAD"];

function edgesFor(state: ClaimState): readonly ClaimState[] {
  const main = MAIN_PATH[state] ?? [];

  if (TERMINAL_STATES.includes(state)) {
    return main;
  }

  const sides = NON_TERMINAL_SIDE_EDGES.filter((side) => side !== state);
  const edges = [...main, ...sides];

  return [...new Set(edges)];
}

export const CLAIM_STATE_TRANSITIONS: Record<
  ClaimState,
  readonly ClaimState[]
> = {
  RECEIVED: edgesFor("RECEIVED"),
  TRIAGED: edgesFor("TRIAGED"),
  MATCHED: edgesFor("MATCHED"),
  DOCS_CHECKED: edgesFor("DOCS_CHECKED"),
  DOCS_PENDING: edgesFor("DOCS_PENDING"),
  READY: edgesFor("READY"),
  COVERAGE_CHECKED: edgesFor("COVERAGE_CHECKED"),
  FORM_FILLED: edgesFor("FORM_FILLED"),
  AWAITING_APPROVAL: edgesFor("AWAITING_APPROVAL"),
  SUBMITTED: edgesFor("SUBMITTED"),
  CLOSED: edgesFor("CLOSED"),
  NEEDS_HUMAN: edgesFor("NEEDS_HUMAN"),
  RETRYING: edgesFor("RETRYING"),
  DEAD: edgesFor("DEAD"),
};

export function canTransitionClaimState(
  from: ClaimState,
  to: ClaimState,
): boolean {
  if (from === to) {
    return false;
  }

  return CLAIM_STATE_TRANSITIONS[from].includes(to);
}
