import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, lt, notInArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  agentRuns,
  agentSteps,
  approvals,
  caseEvents,
  checklistItems,
  claims,
  clients,
  coverageAssessmentClauses,
  coverageAssessments,
  documentPages,
  documents,
  escalations,
  extractions,
  formFields,
  jobs,
  llmCalls,
  outbox,
  policies,
  policyClauses,
  submissions,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import type {
  ClaimChecklistItemView,
  ClaimChecklistView,
  ClaimCoverageCitationView,
  ClaimCoverageView,
  ClaimDetail,
  ClaimEmailView,
  ClaimEscalationView,
  ClaimFactView,
  ClaimFormFieldView,
  ClaimFormView,
  ClaimPolicyClausesView,
  ClaimPolicyMatchView,
  ClaimRunView,
  ClaimSummary,
  ClaimSubmissionView,
  DeskOverview,
  DocumentPageView,
  DocumentTextView,
  PolicyClauseView,
} from "../../application/dto";
import {
  ClaimsRepository,
  type ClaimAuditRecord,
  type ClaimHeaderRecord,
  type ClaimRunDetailRecord,
  type ClaimTimelineRecord,
  type ClaimsRepositoryShape,
} from "../../application/ports/claims-repository";
import { claimStateLabel, type ClaimState } from "../../domain/claim";
import { summarizeChecklist } from "../../domain/checklist";
import {
  CLAIM_FACT_FIELDS,
  claimFactDisplayValue,
  claimFactFieldLabel,
  claimFactNeedsReview,
  isRequiredClaimFactField,
} from "../../domain/claim-facts";
import type { AgentRunKind } from "../../domain/agent-trace";
import {
  COVERAGE_TOPICS,
  derivePolicyClausesStatus,
  type CoverageTopic,
} from "../../domain/policy-clauses";
import { deriveCoverageStatus } from "../../domain/coverage";
import {
  claimFormReadyForSubmission,
  isClaimFormFieldKey,
} from "../../domain/claim-form";
import {
  claimSubmitPayloadSchema,
  deriveSubmissionStatus,
} from "../../domain/claim-submission";
import {
  POLICY_MATCH_DETAILS,
  POLICY_MATCH_METHODS,
  type PolicyMatchDetail,
  type PolicyMatchMethod,
} from "../../domain/policy-match";
import { clientEmailPayloadSchema } from "../../domain/client-email";
import { ConflictError, DatabaseError, NotFoundError } from "@/lib/errors";

import { appendCaseEvents } from "./case-event-log";

function toLlmCallStatus(status: string): "COMPLETED" | "FAILED" {
  return status === "COMPLETED" ? "COMPLETED" : "FAILED";
}

function toAgentStepStatus(status: string): "COMPLETED" | "FAILED" {
  return status === "COMPLETED" ? "COMPLETED" : "FAILED";
}

function toPolicyMatchMethod(value: string | null): PolicyMatchMethod | null {
  if (value === null) {
    return null;
  }

  return (POLICY_MATCH_METHODS as readonly string[]).includes(value)
    ? (value as PolicyMatchMethod)
    : null;
}

function toPolicyMatchDetail(value: unknown): PolicyMatchDetail | null {
  return typeof value === "string" &&
    (POLICY_MATCH_DETAILS as readonly string[]).includes(value)
    ? (value as PolicyMatchDetail)
    : null;
}

function toCoverageTopic(value: string): CoverageTopic {
  return (COVERAGE_TOPICS as readonly string[]).includes(value)
    ? (value as CoverageTopic)
    : "OTHER";
}

function toAgentRunKind(value: string): AgentRunKind {
  if (value === "POLICY_CLAUSES" || value === "COVERAGE") {
    return value;
  }

  return "CLAIM_FACTS";
}

function toClausesSkipReason(
  value: unknown,
): "NO_POLICY_DOCUMENT" | "NO_POLICY_TEXT" | null {
  if (value === "NO_POLICY_DOCUMENT" || value === "NO_POLICY_TEXT") {
    return value;
  }

  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export const ClaimsRepositoryLive = Layer.effect(
  ClaimsRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    const loadHeader = async (
      claimId: string,
    ): Promise<ClaimHeaderRecord | null> => {
      const [row] = await db
        .select({
          id: claims.id,
          state: claims.state,
          clientName: clients.name,
        })
        .from(claims)
        .leftJoin(clients, eq(claims.clientId, clients.id))
        .where(eq(claims.id, claimId))
        .limit(1);

      if (row === undefined) {
        return null;
      }

      return {
        id: row.id,
        state: row.state,
        stateLabel: claimStateLabel(row.state),
        clientName: row.clientName,
      };
    };

    return {
      findDetailById: (id: string) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimDetail | null> => {
            const [row] = await db
              .select({
                id: claims.id,
                state: claims.state,
                summary: claims.summary,
                isEval: claims.isEval,
                policyId: claims.policyId,
                policyMatchMethod: claims.policyMatchMethod,
                clientName: clients.name,
                clientEmail: clients.email,
                clientPhone: clients.phone,
                insurer: policies.insurer,
                policyNumber: policies.policyNumber,
                plate: policies.plate,
                franquiaCents: policies.franquiaCents,
                startsOn: policies.startsOn,
                endsOn: policies.endsOn,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, id))
              .limit(1);

            if (!row) {
              return null;
            }

            const client =
              row.clientName !== null &&
              row.clientEmail !== null &&
              row.clientPhone !== null
                ? {
                    name: row.clientName,
                    email: row.clientEmail,
                    phone: row.clientPhone,
                  }
                : null;

            const matchedBy = toPolicyMatchMethod(row.policyMatchMethod);

            const policy =
              row.insurer !== null &&
              row.policyNumber !== null &&
              row.plate !== null &&
              row.franquiaCents !== null &&
              row.startsOn !== null &&
              row.endsOn !== null
                ? {
                    insurer: row.insurer,
                    policyNumber: row.policyNumber,
                    plate: row.plate,
                    franquiaCents: row.franquiaCents,
                    startsOn: row.startsOn,
                    endsOn: row.endsOn,
                    matchedBy,
                  }
                : null;

            const documentRows = await db
              .select({
                id: documents.id,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
                extractionError: documents.extractionError,
                createdAt: documents.createdAt,
              })
              .from(documents)
              .where(eq(documents.claimId, id))
              .orderBy(asc(documents.createdAt), asc(documents.id));

            const checklistRows = await db
              .select({
                itemKey: checklistItems.itemKey,
                label: checklistItems.label,
                required: checklistItems.required,
                status: checklistItems.status,
                detail: checklistItems.detail,
                evidenceDocumentId: checklistItems.evidenceDocumentId,
                position: checklistItems.position,
                checkedAt: checklistItems.checkedAt,
              })
              .from(checklistItems)
              .where(eq(checklistItems.claimId, id))
              .orderBy(asc(checklistItems.position));

            const documentsById = new Map(
              documentRows.map((document) => [document.id, document]),
            );
            const checklistItemViews: ClaimChecklistItemView[] =
              checklistRows.map((checklistRow) => {
                const evidenceDocument =
                  checklistRow.evidenceDocumentId === null
                    ? null
                    : (documentsById.get(checklistRow.evidenceDocumentId) ??
                      null);

                return {
                  key: checklistRow.itemKey,
                  label: checklistRow.label,
                  required: checklistRow.required,
                  status: checklistRow.status,
                  detail: checklistRow.detail,
                  evidence:
                    evidenceDocument === null
                      ? null
                      : {
                          documentId: evidenceDocument.id,
                          filename: evidenceDocument.filename,
                          kind: evidenceDocument.kind,
                          mime: evidenceDocument.mime,
                        },
                };
              });
            const checklistSummary = summarizeChecklist(checklistItemViews);
            const checklist: ClaimChecklistView = {
              status:
                checklistItemViews.length === 0
                  ? "PENDING"
                  : checklistSummary.hasMissingRequired
                    ? "DOCS_PENDING"
                    : "READY",
              checkedAt: checklistRows[0]?.checkedAt ?? null,
              counts: checklistSummary.counts,
              items: checklistItemViews,
            };

            const factRows = await db
              .select({
                field: extractions.field,
                value: extractions.value,
                confidence: extractions.confidence,
                documentId: extractions.documentId,
                pageNumber: extractions.pageNumber,
                quote: extractions.quote,
                filename: documents.filename,
              })
              .from(extractions)
              .leftJoin(documents, eq(extractions.documentId, documents.id))
              .where(eq(extractions.claimId, id));

            const factByField = new Map(
              factRows.map((factRow) => [factRow.field, factRow]),
            );

            const facts: ClaimFactView[] =
              factRows.length === 0
                ? []
                : CLAIM_FACT_FIELDS.map((field) => {
                    const factRow = factByField.get(field);
                    const value = factRow?.value ?? null;
                    const confidence = factRow?.confidence ?? 0;
                    const citation =
                      factRow !== undefined &&
                      factRow.documentId !== null &&
                      factRow.pageNumber !== null &&
                      factRow.quote !== null &&
                      factRow.filename !== null
                        ? {
                            documentId: factRow.documentId,
                            documentFilename: factRow.filename,
                            pageNumber: factRow.pageNumber,
                            quote: factRow.quote,
                          }
                        : null;

                    return {
                      field,
                      label: claimFactFieldLabel(field),
                      value: claimFactDisplayValue(field, value),
                      confidence,
                      required: isRequiredClaimFactField(field),
                      citation,
                      needsReview: claimFactNeedsReview(
                        field,
                        value,
                        confidence,
                        citation !== null,
                      ),
                    };
                  });

            const runRows = await db
              .select()
              .from(agentRuns)
              .where(eq(agentRuns.claimId, id))
              .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id));

            const runIds = runRows.map((runRow) => runRow.id);
            const callRows =
              runIds.length === 0
                ? []
                : await db
                    .select({
                      id: llmCalls.id,
                      runId: llmCalls.runId,
                      attempt: llmCalls.attempt,
                      model: llmCalls.model,
                      status: llmCalls.status,
                      inputTokens: llmCalls.inputTokens,
                      outputTokens: llmCalls.outputTokens,
                      costUsdMicros: llmCalls.costUsdMicros,
                      latencyMs: llmCalls.latencyMs,
                      error: llmCalls.error,
                    })
                    .from(llmCalls)
                    .where(inArray(llmCalls.runId, runIds))
                    .orderBy(
                      asc(llmCalls.attempt),
                      asc(llmCalls.createdAt),
                      asc(llmCalls.id),
                    );

            const callsByRun = new Map<string, ClaimRunView["calls"]>();

            for (const call of callRows) {
              const runCalls = callsByRun.get(call.runId) ?? [];

              runCalls.push({
                id: call.id,
                attempt: call.attempt,
                model: call.model,
                status: toLlmCallStatus(call.status),
                inputTokens: call.inputTokens,
                outputTokens: call.outputTokens,
                costUsdMicros: call.costUsdMicros,
                latencyMs: call.latencyMs,
                error: call.error,
              });
              callsByRun.set(call.runId, runCalls);
            }

            const runs: ClaimRunView[] = runRows.map((runRow) => ({
              id: runRow.id,
              kind: toAgentRunKind(runRow.kind),
              status: runRow.status,
              model: runRow.model,
              promptVersion: runRow.promptVersion,
              startedAt: runRow.startedAt,
              finishedAt: runRow.finishedAt,
              inputTokens: runRow.inputTokens,
              outputTokens: runRow.outputTokens,
              costUsdMicros: runRow.costUsdMicros,
              latencyMs: runRow.latencyMs,
              error: runRow.error,
              calls: callsByRun.get(runRow.id) ?? [],
            }));

            const clauseRows =
              row.policyId === null
                ? []
                : await db
                    .select({
                      id: policyClauses.id,
                      clauseRef: policyClauses.clauseRef,
                      title: policyClauses.title,
                      coverageTopic: policyClauses.coverageTopic,
                      pageNumber: policyClauses.pageNumber,
                      quote: policyClauses.quote,
                      documentId: policyClauses.documentId,
                      documentFilename: documents.filename,
                    })
                    .from(policyClauses)
                    .innerJoin(
                      documents,
                      eq(policyClauses.documentId, documents.id),
                    )
                    .where(eq(policyClauses.claimId, id));

            const clauseItems: PolicyClauseView[] = clauseRows
              .map((clause) => ({
                id: clause.id,
                clauseRef: clause.clauseRef,
                title: clause.title,
                coverageTopic: toCoverageTopic(clause.coverageTopic),
                pageNumber: clause.pageNumber,
                quote: clause.quote,
                documentId: clause.documentId,
                documentFilename: clause.documentFilename,
              }))
              .sort(
                (left, right) =>
                  left.pageNumber - right.pageNumber ||
                  left.clauseRef.localeCompare(right.clauseRef, undefined, {
                    numeric: true,
                  }),
              );

            const policyEventRows = await db
              .select({
                type: caseEvents.type,
                payload: caseEvents.payload,
              })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, id),
                  inArray(caseEvents.type, [
                    "POLICY_MATCHED",
                    "POLICY_UNMATCHED",
                    "POLICY_CLAUSES_SKIPPED",
                  ]),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id));

            const latestEvent = (type: string) =>
              policyEventRows.find((event) => event.type === type);

            const unmatchedEvent = latestEvent("POLICY_UNMATCHED");
            const policyMatch: ClaimPolicyMatchView =
              policy !== null
                ? {
                    status: "MATCHED",
                    matchedBy,
                    reason: null,
                    detail: null,
                    policyNumber: policy.policyNumber,
                  }
                : unmatchedEvent
                  ? {
                      status: "UNMATCHED",
                      matchedBy: null,
                      reason: stringOrNull(unmatchedEvent.payload.reason),
                      detail: toPolicyMatchDetail(
                        unmatchedEvent.payload.detail,
                      ),
                      policyNumber: stringOrNull(
                        unmatchedEvent.payload.policyNumber,
                      ),
                    }
                  : {
                      status: "PENDING",
                      matchedBy: null,
                      reason: null,
                      detail: null,
                      policyNumber: null,
                    };

            const latestClauseRun =
              runs.find((run) => run.kind === "POLICY_CLAUSES") ?? null;
            const skipEvent = latestEvent("POLICY_CLAUSES_SKIPPED");
            const clauseStatus = derivePolicyClausesStatus({
              hasPolicy: policy !== null,
              clauseCount: clauseItems.length,
              latestRunStatus:
                latestClauseRun === null || latestClauseRun.status === "RUNNING"
                  ? null
                  : latestClauseRun.status,
            });

            const clausesView: ClaimPolicyClausesView = {
              status: clauseStatus,
              hasPolicyDocument: documentRows.some(
                (document) =>
                  document.kind === "POLICY" &&
                  document.mime === "application/pdf",
              ),
              skippedReason:
                skipEvent === undefined
                  ? null
                  : toClausesSkipReason(skipEvent.payload.reason),
              error:
                clauseStatus === "FAILED"
                  ? (latestClauseRun?.error ??
                    "Unknown clause extraction error.")
                  : null,
              items: clauseItems,
            };

            const [emailApprovalRow] = await db
              .select({
                id: approvals.id,
                status: approvals.status,
                payload: approvals.payload,
                decidedBy: approvals.decidedBy,
                decidedAt: approvals.decidedAt,
                reason: approvals.reason,
              })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, id),
                  eq(approvals.type, "EMAIL_SEND"),
                ),
              )
              .orderBy(desc(approvals.createdAt), desc(approvals.id))
              .limit(1);

            const [emailOutboxRow] =
              emailApprovalRow === undefined
                ? []
                : await db
                    .select({
                      status: outbox.status,
                      sentAt: outbox.sentAt,
                      providerMessageId: outbox.providerMessageId,
                    })
                    .from(outbox)
                    .where(eq(outbox.approvalId, emailApprovalRow.id))
                    .limit(1);

            const [emailSkipEvent] = await db
              .select({ payload: caseEvents.payload })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, id),
                  eq(caseEvents.type, "CLIENT_EMAIL_SKIPPED"),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id))
              .limit(1);

            const emailPayload =
              emailApprovalRow === undefined
                ? null
                : clientEmailPayloadSchema.safeParse(emailApprovalRow.payload);
            const emailSkipReason =
              emailSkipEvent?.payload.reason === "NO_MISSING_ITEMS" ||
              emailSkipEvent?.payload.reason === "NO_RECIPIENT"
                ? emailSkipEvent.payload.reason
                : null;

            const email: ClaimEmailView =
              emailApprovalRow === undefined
                ? {
                    status: "NONE",
                    approvalId: null,
                    to: null,
                    subject: null,
                    body: null,
                    missingItemKeys: [],
                    decidedBy: null,
                    decidedAt: null,
                    reason: null,
                    outbox: null,
                    skippedReason: emailSkipReason,
                  }
                : {
                    status: emailApprovalRow.status,
                    approvalId: emailApprovalRow.id,
                    to:
                      emailPayload?.success === true
                        ? emailPayload.data.to
                        : null,
                    subject:
                      emailPayload?.success === true
                        ? emailPayload.data.subject
                        : null,
                    body:
                      emailPayload?.success === true
                        ? emailPayload.data.body
                        : null,
                    missingItemKeys:
                      emailPayload?.success === true
                        ? emailPayload.data.missingItemKeys
                        : [],
                    decidedBy: emailApprovalRow.decidedBy,
                    decidedAt: emailApprovalRow.decidedAt,
                    reason: emailApprovalRow.reason,
                    outbox:
                      emailOutboxRow === undefined
                        ? null
                        : {
                            status: emailOutboxRow.status,
                            sentAt: emailOutboxRow.sentAt,
                            providerMessageId: emailOutboxRow.providerMessageId,
                          },
                    skippedReason: null,
                  };

            const [coverageAssessmentRow] = await db
              .select({
                id: coverageAssessments.id,
                verdict: coverageAssessments.verdict,
                summary: coverageAssessments.summary,
                confidence: coverageAssessments.confidence,
                notificationDeadline: coverageAssessments.notificationDeadline,
                createdAt: coverageAssessments.createdAt,
              })
              .from(coverageAssessments)
              .where(eq(coverageAssessments.claimId, id))
              .limit(1);

            const coverageClauseRows =
              coverageAssessmentRow === undefined
                ? []
                : await db
                    .select({
                      clauseRef: coverageAssessmentClauses.clauseRef,
                      role: coverageAssessmentClauses.role,
                    })
                    .from(coverageAssessmentClauses)
                    .where(
                      eq(
                        coverageAssessmentClauses.assessmentId,
                        coverageAssessmentRow.id,
                      ),
                    );

            const clauseByRef = new Map(
              clauseItems.map((clause) => [clause.clauseRef, clause]),
            );
            const coverageCitations: ClaimCoverageCitationView[] =
              coverageClauseRows.flatMap((row) => {
                const clause = clauseByRef.get(row.clauseRef);

                return clause === undefined
                  ? []
                  : [
                      {
                        clauseRef: clause.clauseRef,
                        title: clause.title,
                        coverageTopic: clause.coverageTopic,
                        role: row.role,
                        pageNumber: clause.pageNumber,
                        quote: clause.quote,
                        documentId: clause.documentId,
                        documentFilename: clause.documentFilename,
                      },
                    ];
              });

            const [escalationRow] = await db
              .select({
                id: escalations.id,
                reason: escalations.reason,
                detail: escalations.detail,
                status: escalations.status,
                assignedTo: escalations.assignedTo,
                resolution: escalations.resolution,
                resolvedBy: escalations.resolvedBy,
                resolvedAt: escalations.resolvedAt,
                resolutionNote: escalations.resolutionNote,
                createdAt: escalations.createdAt,
                runId: escalations.runId,
              })
              .from(escalations)
              .where(eq(escalations.claimId, id))
              .orderBy(desc(escalations.createdAt), desc(escalations.id))
              .limit(1);

            const latestCoverageRun =
              runs.find((run) => run.kind === "COVERAGE") ?? null;
            const overriddenCoverage =
              escalationRow?.status === "RESOLVED" &&
              escalationRow.resolution === "OVERRIDE_COVERAGE";
            const coverageStatus = deriveCoverageStatus({
              state: row.state,
              assessmentVerdict: coverageAssessmentRow?.verdict ?? null,
              runStatus: latestCoverageRun?.status ?? null,
              hasOpenEscalation: escalationRow?.status === "OPEN",
              overridden: overriddenCoverage,
            });
            const coverage: ClaimCoverageView = {
              status: coverageStatus,
              verdict: coverageAssessmentRow?.verdict ?? null,
              summary: coverageAssessmentRow?.summary ?? null,
              confidence: coverageAssessmentRow?.confidence ?? null,
              notificationDeadline:
                coverageAssessmentRow?.notificationDeadline ?? null,
              franchiseCitation:
                coverageCitations.find(
                  (citation) => citation.role === "FRANCHISE",
                ) ?? null,
              deadlineCitation:
                coverageCitations.find(
                  (citation) => citation.role === "DEADLINE",
                ) ?? null,
              citations: coverageCitations,
              error:
                coverageStatus === "FAILED"
                  ? (latestCoverageRun?.error ??
                    "Unknown coverage pre-check error.")
                  : null,
              assessedAt: coverageAssessmentRow?.createdAt ?? null,
            };
            const escalation: ClaimEscalationView | null =
              escalationRow === undefined
                ? null
                : {
                    id: escalationRow.id,
                    reason: escalationRow.reason,
                    detail: escalationRow.detail,
                    status: escalationRow.status,
                    assignedTo: escalationRow.assignedTo,
                    resolution: escalationRow.resolution,
                    resolvedBy: escalationRow.resolvedBy,
                    resolvedAt: escalationRow.resolvedAt,
                    resolutionNote: escalationRow.resolutionNote,
                    createdAt: escalationRow.createdAt,
                    runId: escalationRow.runId,
                  };

            const formFieldRows = await db
              .select({
                fieldKey: formFields.fieldKey,
                label: formFields.label,
                value: formFields.value,
                required: formFields.required,
                source: formFields.source,
                confidence: formFields.confidence,
                sourceDocumentId: formFields.sourceDocumentId,
                sourcePageNumber: formFields.sourcePageNumber,
                sourceQuote: formFields.sourceQuote,
                templateVersion: formFields.templateVersion,
                updatedBy: formFields.updatedBy,
              })
              .from(formFields)
              .where(eq(formFields.claimId, id))
              .orderBy(asc(formFields.position));

            const formDocumentRow = documentRows.find(
              (document) => document.kind === "CLAIM_FORM",
            );

            const [formFilledEvent] = await db
              .select({ createdAt: caseEvents.createdAt })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, id),
                  eq(caseEvents.type, "CLAIM_FORM_FILLED"),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id))
              .limit(1);

            const [formFailedEvent] = await db
              .select({
                createdAt: caseEvents.createdAt,
                payload: caseEvents.payload,
              })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, id),
                  eq(caseEvents.type, "CLAIM_FORM_FAILED"),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id))
              .limit(1);

            const formMissingRequiredKeys = formFieldRows
              .filter((field) => field.required && field.value === null)
              .map((field) => field.fieldKey);
            const formError =
              formFailedEvent !== undefined &&
              (formFilledEvent === undefined ||
                formFailedEvent.createdAt.getTime() >
                  formFilledEvent.createdAt.getTime())
                ? (stringOrNull(formFailedEvent.payload.message) ??
                  "The claim form could not be filled.")
                : null;
            const formStatus: ClaimFormView["status"] =
              formError !== null
                ? "FAILED"
                : formDocumentRow === undefined
                  ? (
                      [
                        "COVERAGE_CHECKED",
                        "FORM_FILLED",
                        "AWAITING_APPROVAL",
                        "SUBMITTED",
                        "CLOSED",
                      ] as readonly ClaimState[]
                    ).includes(row.state)
                    ? "PENDING"
                    : "NONE"
                  : formMissingRequiredKeys.length > 0
                    ? "NEEDS_INPUT"
                    : "FILLED";
            const formFieldViews: ClaimFormFieldView[] = formFieldRows.flatMap(
              (field) => {
                if (!isClaimFormFieldKey(field.fieldKey)) {
                  return [];
                }

                const citationDocument =
                  field.sourceDocumentId === null
                    ? undefined
                    : documentsById.get(field.sourceDocumentId);
                const citation =
                  field.sourceDocumentId !== null &&
                  field.sourcePageNumber !== null &&
                  field.sourceQuote !== null &&
                  citationDocument !== undefined
                    ? {
                        documentId: field.sourceDocumentId,
                        documentFilename: citationDocument.filename,
                        pageNumber: field.sourcePageNumber,
                        quote: field.sourceQuote,
                      }
                    : null;

                return [
                  {
                    key: field.fieldKey,
                    label: field.label,
                    value: field.value,
                    required: field.required,
                    source: field.source,
                    confidence: field.confidence,
                    citation,
                    updatedBy: field.updatedBy,
                  },
                ];
              },
            );

            const form: ClaimFormView = {
              status: formStatus,
              readyForSubmission: claimFormReadyForSubmission({
                hasDocument: formDocumentRow !== undefined,
                state: row.state,
                missingRequiredKeys: formMissingRequiredKeys,
              }),
              templateVersion: formFieldRows[0]?.templateVersion ?? null,
              document:
                formDocumentRow === undefined
                  ? null
                  : {
                      id: formDocumentRow.id,
                      filename: formDocumentRow.filename,
                      mime: formDocumentRow.mime,
                      sizeBytes: formDocumentRow.sizeBytes,
                    },
              fields: formFieldViews,
              missingRequiredKeys: formMissingRequiredKeys,
              filledAt: formFilledEvent?.createdAt ?? null,
              error: formError,
            };

            const [submissionApprovalRow] = await db
              .select({
                id: approvals.id,
                status: approvals.status,
                payload: approvals.payload,
                decidedBy: approvals.decidedBy,
                decidedAt: approvals.decidedAt,
                reason: approvals.reason,
              })
              .from(approvals)
              .where(
                and(
                  eq(approvals.claimId, id),
                  eq(approvals.type, "CLAIM_SUBMIT"),
                ),
              )
              .orderBy(desc(approvals.createdAt), desc(approvals.id))
              .limit(1);

            const [submissionRow] = await db
              .select({
                id: submissions.id,
                status: submissions.status,
                gateway: submissions.gateway,
                reference: submissions.reference,
                submittedAt: submissions.submittedAt,
                attempts: submissions.attempts,
                lastError: submissions.lastError,
                simulateOutage: submissions.simulateOutage,
                formDocumentId: submissions.formDocumentId,
              })
              .from(submissions)
              .where(eq(submissions.claimId, id))
              .limit(1);

            const [submitJobRow] = await db
              .select({
                maxAttempts: jobs.maxAttempts,
                status: jobs.status,
                lastError: jobs.lastError,
              })
              .from(jobs)
              .where(and(eq(jobs.claimId, id), eq(jobs.step, "submit-claim")))
              .orderBy(desc(jobs.createdAt), desc(jobs.id))
              .limit(1);

            const submissionApprovalPayload =
              submissionApprovalRow === undefined
                ? null
                : claimSubmitPayloadSchema.safeParse(
                    submissionApprovalRow.payload,
                  );
            const submissionFormDocumentId =
              submissionRow?.formDocumentId ??
              (submissionApprovalPayload?.success === true
                ? submissionApprovalPayload.data.documentId
                : null);
            const submissionFormDocument =
              submissionFormDocumentId === null
                ? undefined
                : documentsById.get(submissionFormDocumentId);

            const submission: ClaimSubmissionView = {
              status: deriveSubmissionStatus({
                claimState: row.state,
                approvalStatus: submissionApprovalRow?.status ?? null,
                submissionStatus: submissionRow?.status ?? null,
                formReady: form.readyForSubmission,
              }),
              approvalId: submissionApprovalRow?.id ?? null,
              approvalStatus: submissionApprovalRow?.status ?? null,
              decidedBy: submissionApprovalRow?.decidedBy ?? null,
              decidedAt: submissionApprovalRow?.decidedAt ?? null,
              reason: submissionApprovalRow?.reason ?? null,
              submissionId: submissionRow?.id ?? null,
              gateway: submissionRow?.gateway ?? null,
              reference: submissionRow?.reference ?? null,
              submittedAt: submissionRow?.submittedAt ?? null,
              attempts: submissionRow?.attempts ?? 0,
              maxAttempts: submitJobRow?.maxAttempts ?? null,
              lastError:
                submissionRow?.lastError ?? submitJobRow?.lastError ?? null,
              simulateOutage: submissionRow?.simulateOutage ?? false,
              formDocumentId: submissionFormDocumentId,
              formFilename: submissionFormDocument?.filename ?? null,
            };

            return {
              id: row.id,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              summary: row.summary,
              isEval: row.isEval,
              client,
              policy,
              policyMatch,
              policyClauses: clausesView,
              checklist,
              email,
              coverage,
              escalation,
              form,
              submission,
              documents: documentRows,
              facts,
              runs,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findTimeline: (input) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimTimelineRecord | null> => {
            const claim = await loadHeader(input.claimId);

            if (claim === null) {
              return null;
            }

            const rows = await db
              .select({
                id: caseEvents.id,
                seq: caseEvents.seq,
                actor: caseEvents.actor,
                type: caseEvents.type,
                payload: caseEvents.payload,
                createdAt: caseEvents.createdAt,
              })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, input.claimId),
                  input.beforeSeq === null
                    ? undefined
                    : lt(caseEvents.seq, input.beforeSeq),
                ),
              )
              .orderBy(desc(caseEvents.seq))
              .limit(input.limit + 1);

            const hasMore = rows.length > input.limit;
            const page = rows.slice(0, input.limit).reverse();

            const [countRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(caseEvents)
              .where(eq(caseEvents.claimId, input.claimId));

            return {
              claim,
              events: page,
              total: countRow?.value ?? 0,
              nextBeforeSeq: hasMore && page.length > 0 ? page[0].seq : null,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findAuditChain: (claimId) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimAuditRecord | null> => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                clientName: clients.name,
                auditHeadHash: claims.auditHeadHash,
                auditEventCount: claims.auditEventCount,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .where(eq(claims.id, claimId))
              .limit(1);

            if (claimRow === undefined) {
              return null;
            }

            const events = await db
              .select({
                id: caseEvents.id,
                claimId: caseEvents.claimId,
                seq: caseEvents.seq,
                actor: caseEvents.actor,
                type: caseEvents.type,
                payload: caseEvents.payload,
                createdAt: caseEvents.createdAt,
                prevHash: caseEvents.prevHash,
                hash: caseEvents.hash,
                hashVersion: caseEvents.hashVersion,
              })
              .from(caseEvents)
              .where(eq(caseEvents.claimId, claimId))
              .orderBy(asc(caseEvents.seq));

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
                stateLabel: claimStateLabel(claimRow.state),
                clientName: claimRow.clientName,
              },
              headHash: claimRow.auditHeadHash,
              headCount: claimRow.auditEventCount,
              events,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findRunDetail: (input) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimRunDetailRecord | null> => {
            const [claimRow] = await db
              .select({
                id: claims.id,
                state: claims.state,
                clientName: clients.name,
                nif: clients.nif,
                email: clients.email,
                phone: clients.phone,
                plate: policies.plate,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, input.claimId))
              .limit(1);

            if (claimRow === undefined) {
              return null;
            }

            const [runRow] = await db
              .select()
              .from(agentRuns)
              .where(
                and(
                  eq(agentRuns.id, input.runId),
                  eq(agentRuns.claimId, input.claimId),
                ),
              )
              .limit(1);

            if (runRow === undefined) {
              return null;
            }

            const stepRows = await db
              .select()
              .from(agentSteps)
              .where(eq(agentSteps.runId, runRow.id))
              .orderBy(asc(agentSteps.createdAt), asc(agentSteps.id));

            const callRows = await db
              .select({
                id: llmCalls.id,
                attempt: llmCalls.attempt,
                model: llmCalls.model,
                status: llmCalls.status,
                inputTokens: llmCalls.inputTokens,
                outputTokens: llmCalls.outputTokens,
                costUsdMicros: llmCalls.costUsdMicros,
                latencyMs: llmCalls.latencyMs,
                error: llmCalls.error,
                createdAt: llmCalls.createdAt,
              })
              .from(llmCalls)
              .where(eq(llmCalls.runId, runRow.id))
              .orderBy(
                asc(llmCalls.attempt),
                asc(llmCalls.createdAt),
                asc(llmCalls.id),
              );

            return {
              claim: {
                id: claimRow.id,
                state: claimRow.state,
                stateLabel: claimStateLabel(claimRow.state),
                clientName: claimRow.clientName,
              },
              run: {
                id: runRow.id,
                kind: toAgentRunKind(runRow.kind),
                status: runRow.status,
                model: runRow.model,
                promptVersion: runRow.promptVersion,
                startedAt: runRow.startedAt,
                finishedAt: runRow.finishedAt,
                inputTokens: runRow.inputTokens,
                outputTokens: runRow.outputTokens,
                costUsdMicros: runRow.costUsdMicros,
                latencyMs: runRow.latencyMs,
                error: runRow.error,
              },
              steps: stepRows.map((step) => ({
                id: step.id,
                name: step.name,
                status: toAgentStepStatus(step.status),
                input: step.input,
                output: step.output,
                error: step.error,
                latencyMs: step.latencyMs,
                createdAt: step.createdAt,
              })),
              calls: callRows.map((call) => ({
                id: call.id,
                attempt: call.attempt,
                model: call.model,
                status: toLlmCallStatus(call.status),
                inputTokens: call.inputTokens,
                outputTokens: call.outputTokens,
                costUsdMicros: call.costUsdMicros,
                latencyMs: call.latencyMs,
                error: call.error,
                createdAt: call.createdAt,
              })),
              sensitive: {
                nif: claimRow.nif,
                email: claimRow.email,
                phone: claimRow.phone,
                plate: claimRow.plate,
              },
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      listSummaries: () =>
        Effect.tryPromise({
          try: async (): Promise<ClaimSummary[]> => {
            const rows = await db
              .select({
                id: claims.id,
                summary: claims.summary,
                state: claims.state,
                createdAt: claims.createdAt,
              })
              .from(claims)
              .where(eq(claims.isEval, false))
              .orderBy(desc(claims.createdAt), desc(claims.id));

            return rows.map((row) => ({
              id: row.id,
              summary: row.summary,
              state: row.state,
              stateLabel: claimStateLabel(row.state),
              createdAt: row.createdAt,
            }));
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      loadDeskOverview: () =>
        Effect.tryPromise({
          try: async (): Promise<DeskOverview> => {
            const [openRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(claims)
              .where(
                and(
                  eq(claims.isEval, false),
                  notInArray(claims.state, ["CLOSED", "DEAD"]),
                ),
              );

            const [approvalRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(approvals)
              .innerJoin(claims, eq(approvals.claimId, claims.id))
              .where(
                and(eq(approvals.status, "PENDING"), eq(claims.isEval, false)),
              );

            const [docsRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(claims)
              .where(
                and(eq(claims.isEval, false), eq(claims.state, "DOCS_PENDING")),
              );

            const [escalationRow] = await db
              .select({ value: sql<number>`count(*)::int` })
              .from(escalations)
              .innerJoin(claims, eq(escalations.claimId, claims.id))
              .where(
                and(eq(escalations.status, "OPEN"), eq(claims.isEval, false)),
              );

            const recentRows = await db
              .select({
                id: claims.id,
                summary: claims.summary,
                state: claims.state,
                createdAt: claims.createdAt,
              })
              .from(claims)
              .where(eq(claims.isEval, false))
              .orderBy(desc(claims.createdAt), desc(claims.id))
              .limit(5);

            return {
              openClaims: openRow?.value ?? 0,
              pendingApprovals: approvalRow?.value ?? 0,
              documentsPending: docsRow?.value ?? 0,
              openEscalations: escalationRow?.value ?? 0,
              recentClaims: recentRows.map((row) => ({
                id: row.id,
                summary: row.summary,
                state: row.state,
                stateLabel: claimStateLabel(row.state),
                createdAt: row.createdAt,
              })),
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      createWithDocuments: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx.insert(claims).values({
                id: input.claim.id,
                claimType: input.claim.claimType,
                isEval: input.claim.isEval,
                state: "RECEIVED",
                summary: input.claim.summary,
                version: 1,
                createdAt: input.claim.now,
                updatedAt: input.claim.now,
              });

              await tx.insert(documents).values(
                input.documents.map((document) => ({
                  id: document.id,
                  claimId: input.claim.id,
                  kind: document.kind,
                  filename: document.filename,
                  mime: document.mime,
                  sizeBytes: document.sizeBytes,
                  storageKey: document.storageKey,
                  createdAt: input.claim.now,
                })),
              );

              await appendCaseEvents(tx, [
                {
                  id: input.event.id,
                  claimId: input.claim.id,
                  actor: input.event.actor,
                  type: input.event.type,
                  payload: input.event.payload,
                  createdAt: input.event.now,
                },
              ]);

              if (input.jobs.length > 0) {
                await tx.insert(jobs).values(
                  input.jobs.map((job) => ({
                    id: job.id,
                    claimId: input.claim.id,
                    step: job.step,
                    payload: job.payload,
                    status: "PENDING" as const,
                    attempts: 0,
                    maxAttempts: 3,
                    runAfter: input.claim.now,
                    idempotencyKey: job.idempotencyKey,
                    createdAt: input.claim.now,
                    updatedAt: input.claim.now,
                  })),
                );
              }
            });

            return { id: input.claim.id };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      getState: (id: string) =>
        Effect.tryPromise({
          try: async (): Promise<ClaimState | null> => {
            const [row] = await db
              .select({ state: claims.state })
              .from(claims)
              .where(eq(claims.id, id))
              .limit(1);

            return row?.state ?? null;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      transitionState: (input) =>
        Effect.gen(function* () {
          const row = yield* Effect.tryPromise({
            try: () =>
              db.transaction(async (tx) => {
                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: input.to,
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, input.from),
                    ),
                  )
                  .returning({
                    state: claims.state,
                    version: claims.version,
                  });

                if (!updated) {
                  return null;
                }

                await appendCaseEvents(tx, [
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: input.from,
                      to: input.to,
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                ]);

                return updated;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (!row) {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} is no longer in state ${input.from}`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          return row;
        }),

      findDocumentForExtraction: (documentId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [row] = await db
              .select({
                id: documents.id,
                claimId: documents.claimId,
                filename: documents.filename,
                mime: documents.mime,
                storageKey: documents.storageKey,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
              })
              .from(documents)
              .where(eq(documents.id, documentId))
              .limit(1);

            return row ?? null;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      replaceDocumentPages: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx
                .select({ id: claims.id })
                .from(claims)
                .where(eq(claims.id, input.claimId))
                .for("update");

              await tx
                .delete(documentPages)
                .where(eq(documentPages.documentId, input.documentId));

              if (input.pages.length > 0) {
                await tx.insert(documentPages).values(
                  input.pages.map((page) => ({
                    id: randomUUID(),
                    documentId: input.documentId,
                    pageNumber: page.pageNumber,
                    text: page.text,
                    charCount: page.charCount,
                    createdAt: input.now,
                  })),
                );
              }

              await tx
                .update(documents)
                .set({
                  pageCount: input.pageCount,
                  extractionStatus: "READY",
                  extractionError: null,
                })
                .where(eq(documents.id, input.documentId));

              await appendCaseEvents(tx, [
                {
                  id: randomUUID(),
                  claimId: input.claimId,
                  actor: "worker",
                  type: "DOCUMENT_PAGES_EXTRACTED",
                  payload: {
                    documentId: input.documentId,
                    filename: input.filename,
                    pageCount: input.pageCount,
                  },
                  createdAt: input.now,
                },
              ]);

              const pdfRows = await tx
                .select({ extractionStatus: documents.extractionStatus })
                .from(documents)
                .where(
                  and(
                    eq(documents.claimId, input.claimId),
                    eq(documents.mime, "application/pdf"),
                  ),
                );

              if (
                pdfRows.length > 0 &&
                pdfRows.every((row) => row.extractionStatus === "READY")
              ) {
                await tx
                  .insert(jobs)
                  .values({
                    id: randomUUID(),
                    claimId: input.claimId,
                    step: "extract-claim-facts",
                    payload: { claimId: input.claimId },
                    status: "PENDING",
                    attempts: 0,
                    maxAttempts: 3,
                    runAfter: input.now,
                    idempotencyKey: `extract-claim-facts:${input.claimId}`,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing({ target: jobs.idempotencyKey });
              }
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      markDocumentExtractionFailed: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await tx
                .delete(documentPages)
                .where(eq(documentPages.documentId, input.documentId));

              await tx
                .update(documents)
                .set({
                  extractionStatus: "FAILED",
                  extractionError: input.message,
                  pageCount: null,
                })
                .where(eq(documents.id, input.documentId));

              await appendCaseEvents(tx, [
                {
                  id: randomUUID(),
                  claimId: input.claimId,
                  actor: "worker",
                  type: "DOCUMENT_EXTRACTION_FAILED",
                  payload: {
                    documentId: input.documentId,
                    filename: input.filename,
                    reason: input.reason,
                    message: input.message,
                  },
                  createdAt: input.now,
                },
              ]);
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      loadForClientReply: (claimId: string) =>
        Effect.tryPromise({
          try: async () => {
            const [claimRow] = await db
              .select({ id: claims.id, state: claims.state })
              .from(claims)
              .where(eq(claims.id, claimId))
              .limit(1);

            if (!claimRow) {
              return null;
            }

            const [friendlyStatement] = await db
              .select({ id: documents.id })
              .from(documents)
              .where(
                and(
                  eq(documents.claimId, claimId),
                  eq(documents.kind, "FRIENDLY_STATEMENT"),
                ),
              )
              .limit(1);

            return {
              claim: claimRow,
              hasFriendlyStatement: friendlyStatement !== undefined,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      addReplyDocument: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: () =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (!claimRow) {
                  return { kind: "not_found" } as const;
                }

                if (claimRow.state !== "DOCS_PENDING") {
                  return {
                    kind: "skip" as const,
                    reason: "NOT_AWAITING_REPLY" as const,
                  };
                }

                const [existing] = await tx
                  .select({ id: documents.id })
                  .from(documents)
                  .where(
                    and(
                      eq(documents.claimId, input.claimId),
                      eq(documents.kind, "FRIENDLY_STATEMENT"),
                    ),
                  )
                  .limit(1);

                if (existing !== undefined) {
                  return {
                    kind: "skip" as const,
                    reason: "ALREADY_RECEIVED" as const,
                  };
                }

                await tx.insert(documents).values({
                  id: input.documentId,
                  claimId: input.claimId,
                  kind: "FRIENDLY_STATEMENT",
                  filename: input.filename,
                  mime: input.mime,
                  sizeBytes: input.sizeBytes,
                  storageKey: input.storageKey,
                  createdAt: input.now,
                });

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.event.actor,
                    type: input.event.type,
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                if (input.jobs.length > 0) {
                  await tx
                    .insert(jobs)
                    .values(
                      input.jobs.map((job) => ({
                        id: job.id,
                        claimId: input.claimId,
                        step: job.step,
                        payload: job.payload,
                        status: "PENDING" as const,
                        attempts: 0,
                        maxAttempts: 3,
                        runAfter: input.now,
                        idempotencyKey: job.idempotencyKey,
                        createdAt: input.now,
                        updatedAt: input.now,
                      })),
                    )
                    .onConflictDoNothing({ target: jobs.idempotencyKey });
                }

                return { kind: "added" } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({
                resource: "Claim",
                id: input.claimId,
              }),
            );
          }

          if (result.kind === "skip") {
            return {
              status: "SKIPPED" as const,
              reason: result.reason,
            };
          }

          return { status: "ADDED" as const };
        }),

      findDocumentText: (input) =>
        Effect.tryPromise({
          try: async (): Promise<DocumentTextView | null> => {
            const [row] = await db
              .select({
                id: documents.id,
                claimId: documents.claimId,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                pageCount: documents.pageCount,
                extractionStatus: documents.extractionStatus,
                extractionError: documents.extractionError,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.id, input.documentId),
                  eq(documents.claimId, input.claimId),
                ),
              )
              .limit(1);

            if (!row) {
              return null;
            }

            const pageRows = await db
              .select({
                pageNumber: documentPages.pageNumber,
                charCount: documentPages.charCount,
              })
              .from(documentPages)
              .where(eq(documentPages.documentId, row.id))
              .orderBy(asc(documentPages.pageNumber));

            const requestedPage =
              Number.isInteger(input.pageNumber) && input.pageNumber > 0
                ? input.pageNumber
                : 1;
            const selectedPageNumber =
              pageRows.length === 0
                ? null
                : Math.min(requestedPage, pageRows.length);
            let selectedPage: DocumentPageView | null = null;

            if (selectedPageNumber !== null) {
              const [page] = await db
                .select({
                  pageNumber: documentPages.pageNumber,
                  charCount: documentPages.charCount,
                  text: documentPages.text,
                })
                .from(documentPages)
                .where(
                  and(
                    eq(documentPages.documentId, row.id),
                    eq(documentPages.pageNumber, selectedPageNumber),
                  ),
                )
                .limit(1);

              selectedPage = page ?? null;
            }

            return {
              claimId: row.claimId,
              id: row.id,
              kind: row.kind,
              filename: row.filename,
              mime: row.mime,
              sizeBytes: row.sizeBytes,
              pageCount: row.pageCount ?? pageRows.length,
              extractionStatus: row.extractionStatus,
              extractionError: row.extractionError,
              pages: pageRows,
              selectedPage,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies ClaimsRepositoryShape;
  }),
);
