import { z } from "zod";

import {
  isQuoteInPageText,
  normalizeCitationText,
  type CitationPageIndex,
} from "./citation";
import type { DocumentKind } from "./document";

export const MAX_POLICY_CLAUSES = 12;

export const COVERAGE_TOPICS = [
  "COVERAGE",
  "FRANCHISE",
  "EXCLUSION",
  "NOTIFICATION_DEADLINE",
  "DOCUMENTATION",
  "OTHER",
] as const;

export type CoverageTopic = (typeof COVERAGE_TOPICS)[number];

export const COVERAGE_TOPIC_LABELS = {
  COVERAGE: "Coverage",
  FRANCHISE: "Franchise",
  EXCLUSION: "Exclusion",
  NOTIFICATION_DEADLINE: "Notification deadline",
  DOCUMENTATION: "Required documents",
  OTHER: "Other",
} satisfies Record<CoverageTopic, string>;

export function coverageTopicLabel(topic: CoverageTopic): string {
  return COVERAGE_TOPIC_LABELS[topic];
}

export const policyClausesSchema = z.object({
  clauses: z
    .array(
      z.object({
        clauseRef: z
          .string()
          .min(1)
          .max(40)
          .describe("The clause number as printed, for example 4.2."),
        title: z
          .string()
          .min(1)
          .max(120)
          .describe("A short English label for the clause."),
        coverageTopic: z
          .enum(COVERAGE_TOPICS)
          .describe("The coverage topic this clause belongs to."),
        documentId: z
          .string()
          .min(1)
          .describe("The policy document id from the page block."),
        pageNumber: z
          .number()
          .int()
          .min(1)
          .describe("The 1-based page number from the page block."),
        quote: z
          .string()
          .min(1)
          .max(600)
          .describe("An exact quote copied from the cited page."),
        confidence: z.number().int().min(0).max(100),
      }),
    )
    .min(1)
    .max(MAX_POLICY_CLAUSES),
});

export type PolicyClauses = z.infer<typeof policyClausesSchema>;

export type PolicyClause = PolicyClauses["clauses"][number];

export type PolicyClauseIssueCode =
  | "NO_CLAUSES"
  | "TOO_MANY_CLAUSES"
  | "DUPLICATE_CLAUSE_REF"
  | "EMPTY_TITLE"
  | "NOT_POLICY_DOCUMENT"
  | "UNKNOWN_DOCUMENT"
  | "UNKNOWN_PAGE"
  | "QUOTE_NOT_FOUND"
  | "REF_NOT_FOUND";

export type PolicyClauseIssue = {
  clauseRef: string | null;
  code: PolicyClauseIssueCode;
  message: string;
};

export function normalizeClauseRef(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeHeadingText(text: string): string {
  return normalizeCitationText(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function pagePrintsClauseRef(
  clauseRef: string,
  pageText: string,
): boolean {
  const escaped = clauseRef.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  return new RegExp(`clausula\\s+${escaped}(?![0-9])`, "i").test(
    normalizeHeadingText(pageText),
  );
}

export function policyClauseIssues(
  clauses: readonly PolicyClause[],
  index: CitationPageIndex,
  policyDocumentId: string,
): PolicyClauseIssue[] {
  const issues: PolicyClauseIssue[] = [];

  if (clauses.length === 0) {
    issues.push({
      clauseRef: null,
      code: "NO_CLAUSES",
      message: "no coverage clauses were returned",
    });

    return issues;
  }

  if (clauses.length > MAX_POLICY_CLAUSES) {
    issues.push({
      clauseRef: null,
      code: "TOO_MANY_CLAUSES",
      message: `more than ${MAX_POLICY_CLAUSES} clauses were returned`,
    });
  }

  const seen = new Set<string>();

  for (const clause of clauses) {
    const ref = normalizeClauseRef(clause.clauseRef);
    const label = `clause ${clause.clauseRef}`;

    if (seen.has(ref)) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "DUPLICATE_CLAUSE_REF",
        message: `${label}: duplicate clause number`,
      });
    }

    seen.add(ref);

    if (clause.title.trim().length === 0) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "EMPTY_TITLE",
        message: `${label}: empty title`,
      });
    }

    if (clause.documentId !== policyDocumentId) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "NOT_POLICY_DOCUMENT",
        message: `${label}: cited document is not the policy document`,
      });
      continue;
    }

    const pages = index.get(clause.documentId);

    if (pages === undefined) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "UNKNOWN_DOCUMENT",
        message: `${label}: cited document ${clause.documentId} is not part of the claim`,
      });
      continue;
    }

    const pageText = pages.get(clause.pageNumber);

    if (pageText === undefined) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "UNKNOWN_PAGE",
        message: `${label}: cited page ${clause.pageNumber} does not exist`,
      });
      continue;
    }

    if (!isQuoteInPageText(clause.quote, pageText)) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "QUOTE_NOT_FOUND",
        message: `${label}: quote not found on document ${clause.documentId} page ${clause.pageNumber}`,
      });
      continue;
    }

    if (!pagePrintsClauseRef(ref, pageText)) {
      issues.push({
        clauseRef: clause.clauseRef,
        code: "REF_NOT_FOUND",
        message: `${label}: clause number is not printed on page ${clause.pageNumber}`,
      });
    }
  }

  return issues;
}

export type PolicyClausesStatus = "NONE" | "PENDING" | "READY" | "FAILED";

export function derivePolicyClausesStatus(input: {
  hasPolicy: boolean;
  clauseCount: number;
  latestRunStatus: "COMPLETED" | "ESCALATED" | "FAILED" | null;
}): PolicyClausesStatus {
  if (!input.hasPolicy) {
    return "NONE";
  }

  if (input.clauseCount > 0) {
    return "READY";
  }

  if (input.latestRunStatus === "FAILED") {
    return "FAILED";
  }

  return "PENDING";
}

export type PolicyDocumentCandidate = {
  id: string;
  kind: DocumentKind;
  filename: string;
  pages: ReadonlyArray<{ pageNumber: number; text: string }>;
};

export function selectPolicyDocument(
  documents: readonly PolicyDocumentCandidate[],
  policyNumber: string | null,
): PolicyDocumentCandidate | null {
  const byKind = documents.find((document) => document.kind === "POLICY");

  if (byKind !== undefined) {
    return byKind;
  }

  if (policyNumber === null) {
    return null;
  }

  const needle = normalizeCitationText(policyNumber);

  if (needle.length === 0) {
    return null;
  }

  return (
    documents.find((document) =>
      document.pages.some((page) =>
        normalizeCitationText(page.text).includes(needle),
      ),
    ) ?? null
  );
}
