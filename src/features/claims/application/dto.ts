import type { ClaimState } from "../domain/claim";
import type {
  ApprovalStatus,
  ApprovalType,
  OutboxStatus,
} from "../domain/approval";
import type { EscalationResolutionAction, SlaState } from "../domain/handover";
import type {
  AgentRunKind,
  AgentRunStatus,
  AgentStepStatus,
  LlmCallStatus,
} from "../domain/agent-trace";
import type {
  CaseEventChainRowStatus,
  CaseEventChainStatus,
} from "../domain/audit-chain";
import type { TimelineEventTone } from "../domain/timeline";
import type { ChecklistItemStatus } from "../domain/checklist";
import type { ClaimFactField } from "../domain/claim-facts";
import type { FormFieldSource } from "../domain/claim-form";
import type { ClaimSubmissionStatus } from "../domain/claim-submission";
import type {
  DocumentExtractionStatus,
  DocumentKind,
} from "../domain/document";
import type {
  CoverageTopic,
  PolicyClausesStatus,
} from "../domain/policy-clauses";
import type {
  ClaimCoverageStatus,
  CoverageClauseRole,
  CoverageVerdict,
  EscalationReason,
  EscalationStatus,
} from "../domain/coverage";
import type {
  PolicyMatchDetail,
  PolicyMatchMethod,
} from "../domain/policy-match";

export type ClaimDetailClient = {
  name: string;
  email: string;
  phone: string;
};

export type ClaimDetailPolicy = {
  insurer: string;
  policyNumber: string;
  plate: string;
  franquiaCents: number;
  startsOn: string;
  endsOn: string;
  matchedBy: PolicyMatchMethod | null;
};

export type ClaimDocument = {
  id: string;
  kind: DocumentKind;
  filename: string;
  mime: string;
  sizeBytes: number;
  pageCount: number | null;
  extractionStatus: DocumentExtractionStatus;
  extractionError: string | null;
  createdAt: Date;
};

export type ClaimPolicyMatchView = {
  status: "PENDING" | "MATCHED" | "UNMATCHED";
  matchedBy: PolicyMatchMethod | null;
  reason: string | null;
  detail: PolicyMatchDetail | null;
  policyNumber: string | null;
};

export type PolicyClauseView = {
  id: string;
  clauseRef: string;
  title: string;
  coverageTopic: CoverageTopic;
  pageNumber: number;
  quote: string;
  documentId: string;
  documentFilename: string;
};

export type ClaimPolicyClausesView = {
  status: PolicyClausesStatus;
  hasPolicyDocument: boolean;
  skippedReason: "NO_POLICY_DOCUMENT" | "NO_POLICY_TEXT" | null;
  error: string | null;
  items: PolicyClauseView[];
};

export type ClaimChecklistEvidence = {
  documentId: string;
  filename: string;
  kind: DocumentKind;
  mime: string;
};

export type ClaimChecklistItemView = {
  key: string;
  label: string;
  required: boolean;
  status: ChecklistItemStatus;
  detail: string | null;
  evidence: ClaimChecklistEvidence | null;
};

export type ClaimChecklistCounts = {
  present: number;
  missing: number;
  invalid: number;
  needsReview: number;
  required: number;
  requiredPresent: number;
};

export type ClaimChecklistView = {
  status: "PENDING" | "DOCS_PENDING" | "READY";
  checkedAt: Date | null;
  counts: ClaimChecklistCounts;
  items: ClaimChecklistItemView[];
};

export type ClaimEmailStatus = "NONE" | ApprovalStatus;

export type ClaimEmailOutboxView = {
  status: OutboxStatus;
  sentAt: Date | null;
  providerMessageId: string | null;
};

export type ClaimEmailView = {
  status: ClaimEmailStatus;
  approvalId: string | null;
  to: string | null;
  subject: string | null;
  body: string | null;
  missingItemKeys: string[];
  decidedBy: string | null;
  decidedAt: Date | null;
  reason: string | null;
  outbox: ClaimEmailOutboxView | null;
  skippedReason: "NO_MISSING_ITEMS" | "NO_RECIPIENT" | null;
};

export type ClaimCoverageCitationView = {
  clauseRef: string;
  title: string;
  coverageTopic: CoverageTopic;
  role: CoverageClauseRole;
  pageNumber: number;
  quote: string;
  documentId: string;
  documentFilename: string;
};

export type ClaimCoverageView = {
  status: ClaimCoverageStatus;
  verdict: CoverageVerdict | null;
  summary: string | null;
  confidence: number | null;
  notificationDeadline: string | null;
  franchiseCitation: ClaimCoverageCitationView | null;
  deadlineCitation: ClaimCoverageCitationView | null;
  citations: ClaimCoverageCitationView[];
  error: string | null;
  assessedAt: Date | null;
};

export type ClaimEscalationView = {
  id: string;
  reason: EscalationReason;
  detail: string | null;
  status: EscalationStatus;
  assignedTo: string | null;
  resolution: EscalationResolutionAction | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  runId: string | null;
};

export type ClaimFormFieldSource = FormFieldSource;

export type ClaimFormFieldView = {
  key: string;
  label: string;
  value: string | null;
  required: boolean;
  source: ClaimFormFieldSource;
  confidence: number | null;
  citation: ClaimFactCitationView | null;
  updatedBy: string | null;
};

export type ClaimFormStatus =
  "NONE" | "PENDING" | "NEEDS_INPUT" | "FILLED" | "FAILED";

export type ClaimFormDocumentView = {
  id: string;
  filename: string;
  mime: string;
  sizeBytes: number;
};

export type ClaimFormView = {
  status: ClaimFormStatus;
  readyForSubmission: boolean;
  templateVersion: string | null;
  document: ClaimFormDocumentView | null;
  fields: ClaimFormFieldView[];
  missingRequiredKeys: string[];
  filledAt: Date | null;
  error: string | null;
};

export type ClaimSubmissionView = {
  status: ClaimSubmissionStatus;
  approvalId: string | null;
  approvalStatus: ApprovalStatus | null;
  decidedBy: string | null;
  decidedAt: Date | null;
  reason: string | null;
  submissionId: string | null;
  gateway: string | null;
  reference: string | null;
  submittedAt: Date | null;
  attempts: number;
  maxAttempts: number | null;
  lastError: string | null;
  simulateOutage: boolean;
  formDocumentId: string | null;
  formFilename: string | null;
};

export type ClaimDetail = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  summary: string | null;
  isEval: boolean;
  client: ClaimDetailClient | null;
  policy: ClaimDetailPolicy | null;
  policyMatch: ClaimPolicyMatchView;
  policyClauses: ClaimPolicyClausesView;
  checklist: ClaimChecklistView;
  email: ClaimEmailView;
  coverage: ClaimCoverageView;
  escalation: ClaimEscalationView | null;
  form: ClaimFormView;
  submission: ClaimSubmissionView;
  documents: ClaimDocument[];
  facts: ClaimFactView[];
  runs: ClaimRunView[];
};

export type ClaimFactCitationView = {
  documentId: string;
  documentFilename: string;
  pageNumber: number;
  quote: string;
};

export type ClaimFactView = {
  field: ClaimFactField;
  label: string;
  value: string | null;
  confidence: number;
  required: boolean;
  citation: ClaimFactCitationView | null;
  needsReview: boolean;
};

export type DocumentPageMeta = {
  pageNumber: number;
  charCount: number;
};

export type DocumentPageView = {
  pageNumber: number;
  charCount: number;
  text: string;
};

export type DocumentTextView = {
  claimId: string;
  id: string;
  kind: DocumentKind;
  filename: string;
  mime: string;
  sizeBytes: number;
  pageCount: number | null;
  extractionStatus: DocumentExtractionStatus;
  extractionError: string | null;
  pages: DocumentPageMeta[];
  selectedPage: DocumentPageView | null;
};

export type ClaimRunCallView = {
  id: string;
  attempt: number;
  model: string;
  status: LlmCallStatus;
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
  error: string | null;
};

export type ClaimRunView = {
  id: string;
  kind: AgentRunKind;
  status: AgentRunStatus;
  model: string;
  promptVersion: string;
  startedAt: Date;
  finishedAt: Date | null;
  inputTokens: number;
  outputTokens: number;
  costUsdMicros: number | null;
  latencyMs: number;
  error: string | null;
  calls: ClaimRunCallView[];
};

export type ClaimHeader = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  clientName: string | null;
};

export type ClaimTimelineEventView = {
  id: string;
  seq: number;
  type: string;
  label: string;
  tone: TimelineEventTone;
  actorLabel: string;
  detail: string | null;
  runId: string | null;
  createdAt: Date;
};

export type ClaimAuditSummary = {
  status: CaseEventChainStatus;
  checked: number;
  legacy: number;
  firstBrokenSeq: number | null;
  detail: string | null;
  headHash: string | null;
  headCount: number;
};

export type ClaimAuditEventView = {
  id: string;
  seq: number;
  type: string;
  actor: string;
  createdAt: Date;
  hash: string | null;
  prevHash: string | null;
  hashVersion: string | null;
  status: CaseEventChainRowStatus;
  detail: string | null;
};

export type ClaimAuditView = ClaimAuditSummary & {
  claim: ClaimHeader;
  events: ClaimAuditEventView[];
};

export type ClaimTimelineView = {
  claim: ClaimHeader;
  events: ClaimTimelineEventView[];
  total: number;
  nextBeforeSeq: number | null;
  audit: ClaimAuditSummary;
};

export type ClaimRunStepView = {
  id: string;
  name: string;
  status: AgentStepStatus;
  latencyMs: number;
  error: string | null;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
};

export type ClaimRunDetailView = {
  claim: ClaimHeader;
  run: ClaimRunView;
  steps: ClaimRunStepView[];
};

export type ClaimTraceExport = {
  schemaVersion: "perito.trace/v1";
  claimId: string;
  run: {
    id: string;
    kind: AgentRunKind;
    status: AgentRunStatus;
    model: string;
    promptVersion: string;
    startedAt: string;
    finishedAt: string | null;
    inputTokens: number;
    outputTokens: number;
    costUsdMicros: number | null;
    latencyMs: number;
    error: string | null;
  };
  steps: Array<{
    id: string;
    name: string;
    status: AgentStepStatus;
    latencyMs: number;
    error: string | null;
    createdAt: string;
    input: Record<string, unknown>;
    output: Record<string, unknown> | null;
  }>;
  calls: Array<{
    id: string;
    attempt: number;
    model: string;
    status: LlmCallStatus;
    inputTokens: number;
    outputTokens: number;
    costUsdMicros: number | null;
    latencyMs: number;
    error: string | null;
    createdAt: string;
  }>;
};

export type ClaimSummary = {
  id: string;
  summary: string | null;
  state: ClaimState;
  stateLabel: string;
  createdAt: Date;
};

export const HANDOVER_EVIDENCE_KINDS = [
  "FACT",
  "CLAUSE",
  "RUN",
  "APPROVAL",
  "SUBMISSION",
  "TIMELINE",
] as const;

export type HandoverEvidenceKind = (typeof HANDOVER_EVIDENCE_KINDS)[number];

export type HandoverEvidenceView = {
  kind: HandoverEvidenceKind;
  label: string;
  detail: string | null;
  href: string | null;
};

export type HandoverCaseView = {
  escalationId: string;
  claimId: string;
  claimSummary: string | null;
  clientName: string | null;
  policyNumber: string | null;
  claimState: ClaimState;
  claimStateLabel: string;
  reason: EscalationReason;
  reasonLabel: string;
  detail: string | null;
  recommendedAction: string;
  assignedTo: string | null;
  createdAt: Date;
  ageMinutes: number;
  slaHours: number;
  slaState: SlaState;
  allowedActions: readonly EscalationResolutionAction[];
  evidence: HandoverEvidenceView[];
};

export type HandoverResolvedCaseView = HandoverCaseView & {
  resolution: EscalationResolutionAction | null;
  resolutionLabel: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
};

export type HandoverQueueView = {
  open: HandoverCaseView[];
  resolved: HandoverResolvedCaseView[];
  policies: Array<{ id: string; label: string }>;
  counts: {
    open: number;
    breached: number;
    assignedToMe: number;
  };
};

export type ApprovalQueueEmailView = {
  to: string;
  subject: string;
  body: string;
  missingItemKeys: string[];
};

export type ApprovalQueueSubmissionView = {
  documentId: string;
  filename: string | null;
  sha256Short: string;
  fieldCount: number;
  templateVersion: string;
};

export type ApprovalQueueItemView = {
  approvalId: string;
  claimId: string;
  claimSummary: string | null;
  clientName: string | null;
  policyNumber: string | null;
  claimState: ClaimState;
  claimStateLabel: string;
  type: ApprovalType;
  typeLabel: string;
  createdAt: Date;
  ageMinutes: number;
  slaHours: number;
  slaState: SlaState;
  stale: boolean;
  email: ApprovalQueueEmailView | null;
  submission: ApprovalQueueSubmissionView | null;
};

export type ApprovalQueueView = {
  pending: ApprovalQueueItemView[];
  counts: {
    pending: number;
    email: number;
    submission: number;
    breached: number;
  };
};

export type DeskOverview = {
  openClaims: number;
  pendingApprovals: number;
  documentsPending: number;
  openEscalations: number;
  recentClaims: ClaimSummary[];
};
