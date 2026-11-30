import { CLAIM_STATES, claimStateLabel, type ClaimState } from "./claim";

export type TimelineEventTone = "info" | "success" | "warning" | "danger";

const EVENT_LABELS: Record<string, string> = {
  CLAIM_RECEIVED: "Claim received",
  CLAIM_STATE_CHANGED: "State changed",
  DOCUMENT_PAGES_EXTRACTED: "Document text extracted",
  DOCUMENT_EXTRACTION_FAILED: "Document extraction failed",
  CLAIM_FACTS_EXTRACTED: "Claim facts extracted",
  CLAIM_FACTS_FAILED: "Claim facts extraction failed",
  POLICY_MATCHED: "Policy matched",
  POLICY_UNMATCHED: "Policy not matched",
  POLICY_CLAUSES_EXTRACTED: "Policy clauses extracted",
  POLICY_CLAUSES_FAILED: "Policy clauses extraction failed",
  POLICY_CLAUSES_SKIPPED: "Policy clauses skipped",
  DOCUMENTS_CHECKED: "Documents checked",
  CLIENT_EMAIL_DRAFTED: "Client email drafted",
  CLIENT_EMAIL_SENT: "Client email sent",
  CLIENT_EMAIL_REJECTED: "Client email rejected",
  CLIENT_EMAIL_SKIPPED: "Client email skipped",
  CLIENT_REPLY_RECEIVED: "Client reply received",
  COVERAGE_ASSESSED: "Coverage assessed",
  COVERAGE_ESCALATED: "Coverage escalated",
  COVERAGE_FAILED: "Coverage check failed",
  CLAIM_FORM_FILLED: "Claim form filled",
  CLAIM_FORM_INPUT_SAVED: "Claim form inputs saved",
  CLAIM_FORM_FAILED: "Claim form failed",
  CLAIM_SUBMIT_REQUESTED: "Submission requested",
  CLAIM_SUBMIT_APPROVED: "Submission approved",
  CLAIM_SUBMIT_REJECTED: "Submission rejected",
  SUBMISSION_ATTEMPT: "Submission attempt",
  SUBMISSION_RETRY: "Submission retry",
  SUBMISSION_SUCCEEDED: "Submission succeeded",
  SUBMISSION_FAILED: "Submission failed",
};

const SUCCESS_EVENTS = new Set([
  "CLAIM_RECEIVED",
  "DOCUMENT_PAGES_EXTRACTED",
  "CLAIM_FACTS_EXTRACTED",
  "POLICY_MATCHED",
  "POLICY_CLAUSES_EXTRACTED",
  "DOCUMENTS_CHECKED",
  "CLIENT_EMAIL_SENT",
  "CLIENT_REPLY_RECEIVED",
  "COVERAGE_ASSESSED",
  "CLAIM_FORM_FILLED",
  "CLAIM_FORM_INPUT_SAVED",
  "CLAIM_SUBMIT_APPROVED",
  "SUBMISSION_SUCCEEDED",
]);

const WARNING_EVENTS = new Set([
  "POLICY_CLAUSES_SKIPPED",
  "CLIENT_EMAIL_DRAFTED",
  "CLIENT_EMAIL_SKIPPED",
  "CLAIM_SUBMIT_REQUESTED",
  "SUBMISSION_ATTEMPT",
  "SUBMISSION_RETRY",
]);

const DANGER_EVENTS = new Set([
  "DOCUMENT_EXTRACTION_FAILED",
  "CLAIM_FACTS_FAILED",
  "POLICY_UNMATCHED",
  "POLICY_CLAUSES_FAILED",
  "CLIENT_EMAIL_REJECTED",
  "COVERAGE_ESCALATED",
  "COVERAGE_FAILED",
  "CLAIM_FORM_FAILED",
  "CLAIM_SUBMIT_REJECTED",
  "SUBMISSION_FAILED",
]);

function humanizeType(type: string): string {
  const words = type.toLowerCase().replace(/_/g, " ");

  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function timelineEventLabel(type: string): string {
  return EVENT_LABELS[type] ?? humanizeType(type);
}

export function timelineEventTone(type: string): TimelineEventTone {
  if (SUCCESS_EVENTS.has(type)) {
    return "success";
  }

  if (WARNING_EVENTS.has(type)) {
    return "warning";
  }

  if (DANGER_EVENTS.has(type)) {
    return "danger";
  }

  return "info";
}

export function timelineActorLabel(actor: string): string {
  if (actor === "worker") {
    return "Perito";
  }

  if (actor === "client") {
    return "Client";
  }

  if (actor.includes("@")) {
    return "Advisor";
  }

  return actor;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function arrayLength(value: unknown): number | null {
  return Array.isArray(value) ? value.length : null;
}

function isClaimState(value: string): value is ClaimState {
  return (CLAIM_STATES as readonly string[]).includes(value);
}

function stateLabel(value: unknown): string | null {
  const state = stringValue(value);

  return state !== null && isClaimState(state) ? claimStateLabel(state) : state;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function timelineEventDetail(
  type: string,
  payload: Record<string, unknown>,
): string | null {
  switch (type) {
    case "CLAIM_STATE_CHANGED": {
      const from = stateLabel(payload.from);
      const to = stateLabel(payload.to);

      return from !== null && to !== null ? `${from} → ${to}` : null;
    }
    case "CLAIM_RECEIVED": {
      const count = arrayLength(payload.documents);

      return count === null
        ? null
        : `${countLabel(count, "document", "documents")} received`;
    }
    case "DOCUMENT_PAGES_EXTRACTED": {
      const pages = numberValue(payload.pageCount);

      return pages === null
        ? null
        : `${countLabel(pages, "page", "pages")} extracted`;
    }
    case "DOCUMENT_EXTRACTION_FAILED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    case "CLAIM_FACTS_EXTRACTED": {
      const fields = numberValue(payload.fieldCount);
      const missing = arrayLength(payload.missingRequiredFields);

      if (fields === null) {
        return null;
      }

      return missing === null
        ? `${countLabel(fields, "field", "fields")} extracted`
        : `${countLabel(fields, "field", "fields")} extracted · ${countLabel(
            missing,
            "required field missing",
            "required fields missing",
          )}`;
    }
    case "CLAIM_FACTS_FAILED":
    case "POLICY_CLAUSES_FAILED":
    case "COVERAGE_FAILED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    case "POLICY_MATCHED": {
      const matchedBy = stringValue(payload.matchedBy);

      return matchedBy === null ? null : `Matched by ${matchedBy}`;
    }
    case "POLICY_UNMATCHED": {
      const detail = stringValue(payload.detail);
      const reason = stringValue(payload.reason);

      return detail ?? reason;
    }
    case "POLICY_CLAUSES_EXTRACTED": {
      const clauses = numberValue(payload.clauseCount);

      return clauses === null
        ? null
        : `${countLabel(clauses, "clause", "clauses")} cited`;
    }
    case "POLICY_CLAUSES_SKIPPED":
    case "CLIENT_EMAIL_SKIPPED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    case "DOCUMENTS_CHECKED": {
      const missing = arrayLength(payload.requiredMissingKeys);
      const target = stateLabel(payload.targetState);

      if (missing !== null) {
        return missing === 0
          ? "All required documents present"
          : `${countLabel(missing, "required document missing", "required documents missing")}`;
      }

      return target;
    }
    case "CLIENT_EMAIL_DRAFTED": {
      const missing = arrayLength(payload.missingItemKeys);

      return missing === null
        ? null
        : `${countLabel(missing, "missing item", "missing items")} in the draft`;
    }
    case "CLIENT_EMAIL_SENT":
      return "Sent after approval";
    case "CLIENT_EMAIL_REJECTED":
    case "CLAIM_SUBMIT_REJECTED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    case "CLIENT_REPLY_RECEIVED":
      return "Friendly statement received";
    case "COVERAGE_ASSESSED": {
      const verdict = stringValue(payload.verdict);
      const confidence = numberValue(payload.confidence);

      if (verdict === null) {
        return null;
      }

      return confidence === null
        ? verdict
        : `${verdict} · ${confidence}% confidence`;
    }
    case "COVERAGE_ESCALATED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    case "CLAIM_FORM_FILLED": {
      const fields = numberValue(payload.fieldCount);
      const missing = arrayLength(payload.missingRequiredKeys);

      if (fields === null) {
        return null;
      }

      return missing === null
        ? `${countLabel(fields, "field", "fields")} filled`
        : `${countLabel(fields, "field", "fields")} filled · ${countLabel(
            missing,
            "advisor input needed",
            "advisor inputs needed",
          )}`;
    }
    case "CLAIM_FORM_INPUT_SAVED": {
      const keys = arrayLength(payload.keys);

      return keys === null
        ? null
        : `${countLabel(keys, "field", "fields")} updated`;
    }
    case "CLAIM_FORM_FAILED":
      return "The claim form could not be filled";
    case "CLAIM_SUBMIT_REQUESTED":
      return "Submission approval requested";
    case "CLAIM_SUBMIT_APPROVED": {
      const outage = payload.simulateOutage === true;

      return outage ? "Approved with a simulated outage" : "Approved";
    }
    case "SUBMISSION_ATTEMPT": {
      const attempt = numberValue(payload.attempt);

      return attempt === null ? null : `Attempt ${attempt}`;
    }
    case "SUBMISSION_RETRY": {
      const attempt = numberValue(payload.attempt);
      const reason = stringValue(payload.reason);

      if (attempt === null) {
        return reason === null ? null : `Reason: ${reason}`;
      }

      return reason === null
        ? `Attempt ${attempt} failed; retrying`
        : `Attempt ${attempt} failed: ${reason}; retrying`;
    }
    case "SUBMISSION_SUCCEEDED": {
      const reference = stringValue(payload.reference);
      const attempts = numberValue(payload.attempts);

      if (reference === null) {
        return attempts === null
          ? null
          : `${countLabel(attempts, "attempt", "attempts")}`;
      }

      return attempts === null
        ? `Receipt ${reference}`
        : `Receipt ${reference} after ${countLabel(attempts, "attempt", "attempts")}`;
    }
    case "SUBMISSION_FAILED": {
      const reason = stringValue(payload.reason);

      return reason === null ? null : `Reason: ${reason}`;
    }
    default:
      return null;
  }
}

export function timelineEventRunId(
  type: string,
  payload: Record<string, unknown>,
): string | null {
  switch (type) {
    case "CLAIM_FACTS_EXTRACTED":
    case "CLAIM_FACTS_FAILED":
    case "POLICY_CLAUSES_EXTRACTED":
    case "POLICY_CLAUSES_FAILED":
    case "COVERAGE_ASSESSED":
    case "COVERAGE_ESCALATED":
    case "COVERAGE_FAILED":
      return stringValue(payload.runId);
    default:
      return null;
  }
}
