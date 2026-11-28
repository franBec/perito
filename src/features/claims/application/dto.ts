import type { ClaimState } from "../domain/claim";
import type {
  DocumentExtractionStatus,
  DocumentKind,
} from "../domain/document";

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
};

export type ClaimDocumentPage = {
  pageNumber: number;
  charCount: number;
  preview: string;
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
  pages: ClaimDocumentPage[];
  createdAt: Date;
};

export type ClaimDetail = {
  id: string;
  state: ClaimState;
  stateLabel: string;
  summary: string | null;
  client: ClaimDetailClient | null;
  policy: ClaimDetailPolicy | null;
  documents: ClaimDocument[];
};

export type ClaimSummary = {
  id: string;
  summary: string | null;
  state: ClaimState;
  stateLabel: string;
  createdAt: Date;
};
