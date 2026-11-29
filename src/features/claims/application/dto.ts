import type { ClaimState } from "../domain/claim";
import type {
  AgentRunKind,
  AgentRunStatus,
  LlmCallStatus,
} from "../domain/agent-trace";
import type { ClaimFactField } from "../domain/claim-facts";
import type {
  DocumentExtractionStatus,
  DocumentKind,
} from "../domain/document";
import type {
  CoverageTopic,
  PolicyClausesStatus,
} from "../domain/policy-clauses";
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

export type ClaimDetail = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  summary: string | null;
  client: ClaimDetailClient | null;
  policy: ClaimDetailPolicy | null;
  policyMatch: ClaimPolicyMatchView;
  policyClauses: ClaimPolicyClausesView;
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

export type ClaimSummary = {
  id: string;
  summary: string | null;
  state: ClaimState;
  stateLabel: string;
  createdAt: Date;
};
