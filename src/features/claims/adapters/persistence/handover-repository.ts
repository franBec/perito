import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  approvals,
  claims,
  clients,
  escalations,
  extractions,
  jobs,
  policies,
  policyClauses,
  submissions,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { DatabaseError } from "@/lib/errors";

import type {
  HandoverCaseView,
  HandoverEvidenceView,
  HandoverResolvedCaseView,
} from "../../application/dto";
import {
  HandoverRepository,
  type AssignEscalationInput,
  type AssignEscalationResult,
  type HandoverPolicyOption,
  type HandoverRepositoryShape,
  type ResolveEscalationInput,
  type ResolveEscalationResult,
} from "../../application/ports/handover-repository";
import { claimStateLabel, type ClaimState } from "../../domain/claim";
import {
  escalationReasonLabel,
  type EscalationReason,
} from "../../domain/coverage";
import {
  minutesSince,
  escalationResolutionActionLabel,
  handoverActions,
  handoverRecommendedAction,
  handoverSlaHours,
  resumePlan,
  slaStateFor,
  type EscalationResolutionAction,
} from "../../domain/handover";
import { canTransitionClaimState } from "../../domain/transitions";
import { appendCaseEvents } from "./case-event-log";

type EscalationRow = {
  id: string;
  claimId: string;
  reason: EscalationReason;
  detail: string | null;
  status: "OPEN" | "RESOLVED";
  assignedTo: string | null;
  resolution: EscalationResolutionAction | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  runId: string | null;
  claimSummary: string | null;
  claimState: ClaimState;
  clientName: string | null;
  policyNumber: string | null;
};

function toResolution(value: string | null): EscalationResolutionAction | null {
  return value === null ? null : (value as EscalationResolutionAction);
}

function evidenceRows(input: {
  claimId: string;
  runId: string | null;
  facts: ReadonlyArray<{
    documentId: string | null;
    pageNumber: number | null;
  }>;
  clauses: ReadonlyArray<{ documentId: string; pageNumber: number }>;
  approvalId: string | null;
  submissionId: string | null;
}): HandoverEvidenceView[] {
  const evidence: HandoverEvidenceView[] = [];

  if (input.facts.length > 0) {
    const cited = input.facts.find(
      (fact) => fact.documentId !== null && fact.pageNumber !== null,
    );

    evidence.push({
      kind: "FACT",
      label: `Facts extracted (${input.facts.length})`,
      detail:
        cited === undefined
          ? null
          : "Open the cited page of the claim document.",
      href:
        cited === undefined
          ? `/claims/${input.claimId}#claim-facts`
          : `/claims/${input.claimId}/documents/${cited.documentId}?page=${cited.pageNumber}`,
    });
  }

  if (input.clauses.length > 0) {
    const first = input.clauses[0];

    evidence.push({
      kind: "CLAUSE",
      label: `Policy clauses stored (${input.clauses.length})`,
      detail: null,
      href: `/claims/${input.claimId}/documents/${first.documentId}?page=${first.pageNumber}`,
    });
  }

  if (input.runId !== null) {
    evidence.push({
      kind: "RUN",
      label: "Agent trace for this decision",
      detail: null,
      href: `/claims/${input.claimId}/runs/${input.runId}`,
    });
  }

  if (input.approvalId !== null) {
    evidence.push({
      kind: "APPROVAL",
      label: "Approval decision",
      detail: null,
      href: `/claims/${input.claimId}#client-email`,
    });
  }

  if (input.submissionId !== null) {
    evidence.push({
      kind: "SUBMISSION",
      label: "Submission record",
      detail: null,
      href: `/claims/${input.claimId}#claim-submission`,
    });
  }

  evidence.push({
    kind: "TIMELINE",
    label: "Case timeline",
    detail: null,
    href: `/claims/${input.claimId}/timeline`,
  });

  return evidence;
}

export const HandoverRepositoryLive = Layer.effect(
  HandoverRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    const loadCases = async (input: {
      status: "OPEN" | "RESOLVED";
      limit: number;
    }): Promise<Array<HandoverCaseView | HandoverResolvedCaseView>> => {
      const rows: EscalationRow[] = await db
        .select({
          id: escalations.id,
          claimId: escalations.claimId,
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
          claimSummary: claims.summary,
          claimState: claims.state,
          clientName: clients.name,
          policyNumber: policies.policyNumber,
        })
        .from(escalations)
        .innerJoin(claims, eq(escalations.claimId, claims.id))
        .leftJoin(clients, eq(claims.clientId, clients.id))
        .leftJoin(policies, eq(claims.policyId, policies.id))
        .where(
          and(eq(escalations.status, input.status), eq(claims.isEval, false)),
        )
        .orderBy(desc(escalations.createdAt), desc(escalations.id))
        .limit(input.limit);

      if (rows.length === 0) {
        return [];
      }

      const claimIds = rows.map((row) => row.claimId);

      const factRows = await db
        .select({
          claimId: extractions.claimId,
          documentId: extractions.documentId,
          pageNumber: extractions.pageNumber,
        })
        .from(extractions)
        .where(inArray(extractions.claimId, claimIds));

      const clauseRows = await db
        .select({
          claimId: policyClauses.claimId,
          documentId: policyClauses.documentId,
          pageNumber: policyClauses.pageNumber,
        })
        .from(policyClauses)
        .where(inArray(policyClauses.claimId, claimIds));

      const approvalRows = await db
        .select({
          claimId: approvals.claimId,
          id: approvals.id,
          type: approvals.type,
          status: approvals.status,
        })
        .from(approvals)
        .where(inArray(approvals.claimId, claimIds))
        .orderBy(desc(approvals.createdAt), desc(approvals.id));

      const submissionRows = await db
        .select({ claimId: submissions.claimId, id: submissions.id })
        .from(submissions)
        .where(inArray(submissions.claimId, claimIds));

      const factsByClaim = new Map<
        string,
        Array<{ documentId: string | null; pageNumber: number | null }>
      >();
      for (const fact of factRows) {
        const list = factsByClaim.get(fact.claimId) ?? [];
        list.push({ documentId: fact.documentId, pageNumber: fact.pageNumber });
        factsByClaim.set(fact.claimId, list);
      }

      const clausesByClaim = new Map<
        string,
        Array<{ documentId: string; pageNumber: number }>
      >();
      for (const clause of clauseRows) {
        const list = clausesByClaim.get(clause.claimId) ?? [];
        list.push({
          documentId: clause.documentId,
          pageNumber: clause.pageNumber,
        });
        clausesByClaim.set(clause.claimId, list);
      }

      const approvalByClaim = new Map<string, string>();
      for (const approval of approvalRows) {
        if (
          !approvalByClaim.has(approval.claimId) &&
          approval.type === "EMAIL_SEND"
        ) {
          approvalByClaim.set(approval.claimId, approval.id);
        }
      }

      const submissionByClaim = new Map<string, string>();
      for (const submission of submissionRows) {
        submissionByClaim.set(submission.claimId, submission.id);
      }

      const now = new Date();

      return rows.map((row) => {
        const slaHours = handoverSlaHours(row.reason);
        const ageMinutes = minutesSince(row.createdAt, now);
        const evidence = evidenceRows({
          claimId: row.claimId,
          runId: row.runId,
          facts: factsByClaim.get(row.claimId) ?? [],
          clauses: clausesByClaim.get(row.claimId) ?? [],
          approvalId:
            row.reason === "CLIENT_EMAIL_REJECTED"
              ? (approvalByClaim.get(row.claimId) ?? null)
              : null,
          submissionId:
            row.reason === "SUBMISSION_REJECTED" ||
            row.reason === "SUBMISSION_FAILED"
              ? (submissionByClaim.get(row.claimId) ?? null)
              : null,
        });
        const base: HandoverCaseView = {
          escalationId: row.id,
          claimId: row.claimId,
          claimSummary: row.claimSummary,
          clientName: row.clientName,
          policyNumber: row.policyNumber,
          claimState: row.claimState,
          claimStateLabel: claimStateLabel(row.claimState),
          reason: row.reason,
          reasonLabel: escalationReasonLabel(row.reason),
          detail: row.detail,
          recommendedAction: handoverRecommendedAction(row.reason),
          assignedTo: row.assignedTo,
          createdAt: row.createdAt,
          ageMinutes,
          slaHours,
          slaState: slaStateFor(ageMinutes, slaHours),
          allowedActions: handoverActions(row.reason),
          evidence,
        };

        if (input.status === "OPEN") {
          return base;
        }

        const resolution = toResolution(row.resolution);

        return {
          ...base,
          resolution,
          resolutionLabel:
            resolution === null
              ? null
              : escalationResolutionActionLabel(resolution),
          resolvedBy: row.resolvedBy,
          resolvedAt: row.resolvedAt,
          resolutionNote: row.resolutionNote,
        } satisfies HandoverResolvedCaseView;
      });
    };

    return {
      listOpen: () =>
        Effect.tryPromise({
          try: async () =>
            (await loadCases({
              status: "OPEN",
              limit: 100,
            })) as HandoverCaseView[],
          catch: (cause) => new DatabaseError({ cause }),
        }),

      listResolved: (limit: number) =>
        Effect.tryPromise({
          try: async () =>
            (await loadCases({
              status: "RESOLVED",
              limit,
            })) as HandoverResolvedCaseView[],
          catch: (cause) => new DatabaseError({ cause }),
        }),

      listPolicyOptions: () =>
        Effect.tryPromise({
          try: async (): Promise<HandoverPolicyOption[]> => {
            const rows = await db
              .select({
                id: policies.id,
                clientId: policies.clientId,
                clientName: clients.name,
                insurer: policies.insurer,
                policyNumber: policies.policyNumber,
                plate: policies.plate,
              })
              .from(policies)
              .innerJoin(clients, eq(policies.clientId, clients.id))
              .orderBy(asc(policies.policyNumber));

            return rows;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      assign: (input: AssignEscalationInput) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async (): Promise<AssignEscalationResult> =>
              db.transaction(async (tx) => {
                const [row] = await tx
                  .select({ id: escalations.id, status: escalations.status })
                  .from(escalations)
                  .where(
                    and(
                      eq(escalations.id, input.escalationId),
                      eq(escalations.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (row === undefined) {
                  return { status: "NOT_FOUND" } as const;
                }

                if (row.status !== "OPEN") {
                  return { status: "ALREADY_RESOLVED" } as const;
                }

                await tx
                  .update(escalations)
                  .set({
                    assignedTo: input.assignee,
                    updatedAt: input.now,
                  })
                  .where(eq(escalations.id, input.escalationId));

                await appendCaseEvents(tx, [
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "ESCALATION_ASSIGNED",
                    payload: {
                      escalationId: input.escalationId,
                      assignedTo: input.assignee,
                    },
                    createdAt: input.now,
                  },
                ]);

                return { status: "ASSIGNED" } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          return result;
        }),

      resolve: (input: ResolveEscalationInput) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async (): Promise<ResolveEscalationResult> =>
              db.transaction(async (tx) => {
                const [escalationRow] = await tx
                  .select({
                    id: escalations.id,
                    claimId: escalations.claimId,
                    reason: escalations.reason,
                    status: escalations.status,
                  })
                  .from(escalations)
                  .where(
                    and(
                      eq(escalations.id, input.escalationId),
                      eq(escalations.claimId, input.claimId),
                    ),
                  )
                  .for("update");

                if (escalationRow === undefined) {
                  return { status: "NOT_FOUND" } as const;
                }

                if (escalationRow.status !== "OPEN") {
                  return { status: "ALREADY_RESOLVED" } as const;
                }

                const [claimRow] = await tx
                  .select({
                    state: claims.state,
                    version: claims.version,
                  })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { status: "NOT_FOUND" } as const;
                }

                if (claimRow.state !== "NEEDS_HUMAN") {
                  return {
                    status: "CLAIM_NOT_NEEDS_HUMAN",
                    state: claimRow.state,
                  } as const;
                }

                const plan = resumePlan({
                  reason: escalationRow.reason,
                  action: input.action,
                  claimId: input.claimId,
                  escalationId: input.escalationId,
                });

                if (plan === null) {
                  return { status: "ACTION_NOT_ALLOWED" } as const;
                }

                if (!canTransitionClaimState(claimRow.state, plan.target)) {
                  return {
                    status: "CONFLICT",
                    from: claimRow.state,
                    to: plan.target,
                  } as const;
                }

                let policyAssignment: {
                  policyId: string;
                  clientId: string;
                } | null = null;

                if (input.action === "ASSIGN_POLICY") {
                  if (input.policyId === null) {
                    return { status: "POLICY_REQUIRED" } as const;
                  }

                  const [policyRow] = await tx
                    .select({
                      id: policies.id,
                      clientId: policies.clientId,
                    })
                    .from(policies)
                    .where(eq(policies.id, input.policyId))
                    .limit(1);

                  if (policyRow === undefined) {
                    return { status: "POLICY_REQUIRED" } as const;
                  }

                  policyAssignment = {
                    policyId: policyRow.id,
                    clientId: policyRow.clientId,
                  };
                }

                const [updated] = await tx
                  .update(claims)
                  .set({
                    state: plan.target,
                    version: sql`${claims.version} + 1`,
                    updatedAt: input.now,
                    ...(policyAssignment === null
                      ? {}
                      : {
                          policyId: policyAssignment.policyId,
                          clientId: policyAssignment.clientId,
                          policyMatchMethod: "ADVISOR",
                        }),
                  })
                  .where(
                    and(
                      eq(claims.id, input.claimId),
                      eq(claims.state, "NEEDS_HUMAN"),
                    ),
                  )
                  .returning({ version: claims.version });

                if (updated === undefined) {
                  return {
                    status: "CONFLICT",
                    from: claimRow.state,
                    to: plan.target,
                  } as const;
                }

                const events: Array<{
                  id: string;
                  claimId: string;
                  actor: string;
                  type: string;
                  payload: Record<string, unknown>;
                  createdAt: Date;
                }> = [
                  {
                    id: input.eventId,
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "ESCALATION_RESOLVED",
                    payload: {
                      escalationId: input.escalationId,
                      reason: escalationRow.reason,
                      action: input.action,
                      from: claimRow.state,
                      to: plan.target,
                      note: input.note,
                      policyId: policyAssignment?.policyId ?? null,
                    },
                    createdAt: input.now,
                  },
                  {
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "CLAIM_STATE_CHANGED",
                    payload: {
                      from: claimRow.state,
                      to: plan.target,
                      version: updated.version,
                    },
                    createdAt: input.now,
                  },
                ];

                if (plan.overridesCoverage) {
                  events.push({
                    id: randomUUID(),
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "COVERAGE_OVERRIDDEN",
                    payload: {
                      escalationId: input.escalationId,
                      reason: escalationRow.reason,
                      note: input.note,
                    },
                    createdAt: input.now,
                  });
                }

                await appendCaseEvents(tx, events);

                await tx
                  .update(escalations)
                  .set({
                    status: "RESOLVED",
                    resolution: input.action,
                    resolvedBy: input.actor,
                    resolvedAt: input.now,
                    resolutionNote: input.note,
                    updatedAt: input.now,
                  })
                  .where(eq(escalations.id, input.escalationId));

                if (plan.followUpJobs.length > 0) {
                  await tx
                    .insert(jobs)
                    .values(
                      plan.followUpJobs.map((job) => ({
                        id: randomUUID(),
                        claimId: input.claimId,
                        step: job.step,
                        payload: {
                          claimId: input.claimId,
                          resume: true,
                          escalationId: input.escalationId,
                        },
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

                return {
                  status: "RESOLVED",
                  state: plan.target,
                  version: updated.version,
                } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          return result;
        }),
    } satisfies HandoverRepositoryShape;
  }),
);
