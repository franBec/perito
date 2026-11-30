import type { ClaimState } from "../domain/claim";
import type { ClaimDetail } from "./dto";

/**
 * States where the worker owns the next move. `DOCS_PENDING`, `NEEDS_HUMAN`,
 * `FORM_FILLED` and the terminal states wait for a person, so polling them
 * would never stop.
 */
const WORKER_STATES: ReadonlySet<ClaimState> = new Set([
  "RECEIVED",
  "TRIAGED",
  "MATCHED",
  "DOCS_CHECKED",
  "READY",
]);

export function claimStateWaitingForWorker(state: ClaimState): boolean {
  return WORKER_STATES.has(state);
}

export function claimWaitingForWorker(
  detail: Pick<ClaimDetail, "state" | "form" | "submission">,
): boolean {
  if (detail.state === "AWAITING_APPROVAL") {
    return detail.submission.status === "SUBMITTING";
  }

  if (detail.state === "COVERAGE_CHECKED") {
    return detail.form.status === "PENDING";
  }

  return claimStateWaitingForWorker(detail.state);
}
