import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Effect, Layer } from "effect";

import {
  caseEvents,
  checklistItems,
  claims,
  clients,
  documents,
  extractions,
  formFields,
  jobs,
  policies,
} from "@/db/schema";
import { Db } from "@/effect/services/db";
import { ConflictError, DatabaseError, NotFoundError } from "@/lib/errors";

import {
  ClaimFormRepository,
  type ClaimFormRepositoryShape,
  type LoadedClaimForm,
} from "../../application/ports/claim-form-repository";
import type { ClaimState } from "../../domain/claim";
import {
  CLAIM_FORM_FIELD_KEYS,
  CLAIM_FORM_TEMPLATE_VERSION,
  claimFormFieldConfig,
} from "../../domain/claim-form";
import { appendCaseEvents } from "./case-event-log";

const PAST_FORM_STATES: readonly ClaimState[] = [
  "AWAITING_APPROVAL",
  "SUBMITTED",
  "CLOSED",
];

function formGuard(
  state: ClaimState,
): { reason: "NOT_COVERED" | "ALREADY_PAST_FORM" } | null {
  if (state === "COVERAGE_CHECKED" || state === "FORM_FILLED") {
    return null;
  }

  return {
    reason: PAST_FORM_STATES.includes(state)
      ? "ALREADY_PAST_FORM"
      : "NOT_COVERED",
  };
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

type FillTransactionResult =
  | { kind: "not_found" }
  | { kind: "skip"; reason: "NOT_COVERED" | "ALREADY_PAST_FORM" }
  | { kind: "conflict" }
  | {
      kind: "ok";
      state: ClaimState;
      version: number;
      documentId: string;
    };

type InputsTransactionResult =
  | { kind: "not_found" }
  | { kind: "skip"; reason: "NOT_COVERED" | "ALREADY_PAST_FORM" }
  | { kind: "ok" };

export const ClaimFormRepositoryLive = Layer.effect(
  ClaimFormRepository,
  Effect.gen(function* () {
    const { db } = yield* Db;

    return {
      loadForFormFill: (claimId: string) =>
        Effect.tryPromise({
          try: async (): Promise<LoadedClaimForm | null> => {
            const [row] = await db
              .select({
                id: claims.id,
                state: claims.state,
                version: claims.version,
                clientName: clients.name,
                clientNif: clients.nif,
                policyNumber: policies.policyNumber,
                policyPlate: policies.plate,
                franquiaCents: policies.franquiaCents,
              })
              .from(claims)
              .leftJoin(clients, eq(claims.clientId, clients.id))
              .leftJoin(policies, eq(claims.policyId, policies.id))
              .where(eq(claims.id, claimId))
              .limit(1);

            if (row === undefined) {
              return null;
            }

            const factRows = await db
              .select({
                field: extractions.field,
                value: extractions.value,
                confidence: extractions.confidence,
                documentId: extractions.documentId,
                pageNumber: extractions.pageNumber,
                quote: extractions.quote,
                documentFilename: documents.filename,
              })
              .from(extractions)
              .leftJoin(documents, eq(extractions.documentId, documents.id))
              .where(eq(extractions.claimId, claimId));

            const documentRows = await db
              .select({
                id: documents.id,
                kind: documents.kind,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                storageKey: documents.storageKey,
              })
              .from(documents)
              .where(eq(documents.claimId, claimId))
              .orderBy(asc(documents.createdAt), asc(documents.id));

            const fieldRows = await db
              .select({
                fieldKey: formFields.fieldKey,
                value: formFields.value,
                source: formFields.source,
                updatedBy: formFields.updatedBy,
              })
              .from(formFields)
              .where(eq(formFields.claimId, claimId))
              .orderBy(asc(formFields.position));

            const formDocumentRow = documentRows.find(
              (document) => document.kind === "CLAIM_FORM",
            );
            const formDocument =
              formDocumentRow === undefined
                ? null
                : {
                    id: formDocumentRow.id,
                    filename: formDocumentRow.filename,
                    mime: formDocumentRow.mime,
                    sizeBytes: formDocumentRow.sizeBytes,
                    storageKey: formDocumentRow.storageKey,
                  };

            const [failureRow] = await db
              .select({
                payload: caseEvents.payload,
                createdAt: caseEvents.createdAt,
              })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, claimId),
                  eq(caseEvents.type, "CLAIM_FORM_FAILED"),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id))
              .limit(1);

            const [filledRow] = await db
              .select({ createdAt: caseEvents.createdAt })
              .from(caseEvents)
              .where(
                and(
                  eq(caseEvents.claimId, claimId),
                  eq(caseEvents.type, "CLAIM_FORM_FILLED"),
                ),
              )
              .orderBy(desc(caseEvents.createdAt), desc(caseEvents.id))
              .limit(1);

            const failure =
              failureRow === undefined ||
              (filledRow !== undefined &&
                filledRow.createdAt.getTime() > failureRow.createdAt.getTime())
                ? null
                : {
                    reason:
                      stringOrNull(failureRow.payload.reason) ?? "UNKNOWN",
                    message:
                      stringOrNull(failureRow.payload.message) ??
                      "The claim form could not be filled.",
                  };

            return {
              claim: {
                id: row.id,
                state: row.state,
                version: row.version,
              },
              policy:
                row.policyNumber === null ||
                row.policyPlate === null ||
                row.franquiaCents === null
                  ? null
                  : {
                      policyNumber: row.policyNumber,
                      plate: row.policyPlate,
                      franquiaCents: row.franquiaCents,
                    },
              client:
                row.clientName === null
                  ? null
                  : { name: row.clientName, nif: row.clientNif },
              facts: factRows.map((fact) => ({
                field: fact.field,
                value: fact.value,
                confidence: fact.confidence,
                documentId: fact.documentId,
                pageNumber: fact.pageNumber,
                quote: fact.quote,
                documentFilename: fact.documentFilename ?? null,
              })),
              documents: documentRows,
              existingFields: fieldRows.map((field) => ({
                fieldKey: field.fieldKey,
                value: field.value,
                source: field.source,
                updatedBy: field.updatedBy,
              })),
              formDocument: formDocument ?? null,
              latestFailure: failure,
            };
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      saveFormFill: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: (): Promise<FillTransactionResult> =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state, version: claims.version })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                const guard = formGuard(claimRow.state);

                if (guard !== null) {
                  return { kind: "skip" as const, reason: guard.reason };
                }

                const [existingDocument] = await tx
                  .select({ id: documents.id })
                  .from(documents)
                  .where(
                    and(
                      eq(documents.claimId, input.claimId),
                      eq(documents.kind, "CLAIM_FORM"),
                    ),
                  )
                  .limit(1);

                const documentId = existingDocument?.id ?? input.document.id;

                if (existingDocument === undefined) {
                  await tx.insert(documents).values({
                    id: documentId,
                    claimId: input.claimId,
                    kind: "CLAIM_FORM",
                    filename: input.document.filename,
                    mime: input.document.mime,
                    sizeBytes: input.document.sizeBytes,
                    storageKey: input.document.storageKey,
                    pageCount: 1,
                    extractionStatus: "READY",
                    createdAt: input.now,
                  });
                } else {
                  await tx
                    .update(documents)
                    .set({
                      filename: input.document.filename,
                      mime: input.document.mime,
                      sizeBytes: input.document.sizeBytes,
                      storageKey: input.document.storageKey,
                      pageCount: 1,
                      extractionStatus: "READY",
                      extractionError: null,
                    })
                    .where(eq(documents.id, documentId));
                }

                await tx
                  .delete(formFields)
                  .where(eq(formFields.claimId, input.claimId));

                await tx.insert(formFields).values(
                  input.fields.map((field) => ({
                    id: randomUUID(),
                    claimId: input.claimId,
                    fieldKey: field.key,
                    label: field.label,
                    templateField: field.templateField,
                    value: field.value,
                    required: field.required,
                    source: field.source,
                    sourceDocumentId: field.citation?.documentId ?? null,
                    sourcePageNumber: field.citation?.pageNumber ?? null,
                    sourceQuote: field.citation?.quote ?? null,
                    confidence: field.confidence,
                    position: field.position,
                    templateVersion: field.templateVersion,
                    updatedBy: field.updatedBy,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })),
                );

                await tx
                  .update(checklistItems)
                  .set({
                    status: "PRESENT",
                    evidenceDocumentId: documentId,
                    detail: `Generated by Perito · ${CLAIM_FORM_TEMPLATE_VERSION}`,
                  })
                  .where(
                    and(
                      eq(checklistItems.claimId, input.claimId),
                      eq(checklistItems.itemKey, "CLAIM_FORM"),
                    ),
                  );

                let state: ClaimState = claimRow.state;
                let version = claimRow.version;

                if (
                  input.targetState === "FORM_FILLED" &&
                  claimRow.state === "COVERAGE_CHECKED"
                ) {
                  const [updated] = await tx
                    .update(claims)
                    .set({
                      state: "FORM_FILLED",
                      version: sql`${claims.version} + 1`,
                      updatedAt: input.now,
                    })
                    .where(
                      and(
                        eq(claims.id, input.claimId),
                        eq(claims.state, "COVERAGE_CHECKED"),
                      ),
                    )
                    .returning({
                      state: claims.state,
                      version: claims.version,
                    });

                  if (updated === undefined) {
                    return { kind: "conflict" } as const;
                  }

                  state = updated.state;
                  version = updated.version;

                  await appendCaseEvents(tx, [
                    {
                      id: randomUUID(),
                      claimId: input.claimId,
                      actor: "worker",
                      type: "CLAIM_STATE_CHANGED",
                      payload: {
                        from: claimRow.state,
                        to: updated.state,
                        version: updated.version,
                      },
                      createdAt: input.now,
                    },
                  ]);
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: "worker",
                    type: "CLAIM_FORM_FILLED",
                    payload: {
                      documentId,
                      templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
                      fieldCount: input.event.fieldCount,
                      missingRequiredKeys: input.event.missingRequiredKeys,
                      advisorInputKeys: input.event.advisorInputKeys,
                      targetState: input.event.targetState,
                      regenerated: input.event.regenerated,
                    },
                    createdAt: input.event.createdAt,
                  },
                ]);

                return {
                  kind: "ok" as const,
                  state,
                  version,
                  documentId,
                };
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({ resource: "Claim", id: input.claimId }),
            );
          }

          if (result.kind === "conflict") {
            return yield* Effect.fail(
              new ConflictError({
                message: `Claim ${input.claimId} left COVERAGE_CHECKED before the form fill committed`,
                reason: "INVALID_STATE_TRANSITION",
              }),
            );
          }

          if (result.kind === "skip") {
            return { applied: false as const, reason: result.reason };
          }

          return {
            applied: true as const,
            state: result.state,
            version: result.version,
            documentId: result.documentId,
          };
        }),

      saveFormInputs: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: (): Promise<InputsTransactionResult> =>
              db.transaction(async (tx) => {
                const [claimRow] = await tx
                  .select({ state: claims.state })
                  .from(claims)
                  .where(eq(claims.id, input.claimId))
                  .for("update");

                if (claimRow === undefined) {
                  return { kind: "not_found" } as const;
                }

                const guard = formGuard(claimRow.state);

                if (guard !== null) {
                  return { kind: "skip" as const, reason: guard.reason };
                }

                for (const entry of input.values) {
                  const config = claimFormFieldConfig(entry.key);
                  const position = CLAIM_FORM_FIELD_KEYS.indexOf(entry.key);

                  await tx
                    .insert(formFields)
                    .values({
                      id: randomUUID(),
                      claimId: input.claimId,
                      fieldKey: config.key,
                      label: config.label,
                      templateField: config.templateField,
                      value: entry.value,
                      required: config.required,
                      source: "ADVISOR_INPUT",
                      sourceDocumentId: null,
                      sourcePageNumber: null,
                      sourceQuote: null,
                      confidence: null,
                      position,
                      templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
                      updatedBy: input.actor,
                      createdAt: input.now,
                      updatedAt: input.now,
                    })
                    .onConflictDoUpdate({
                      target: [formFields.claimId, formFields.fieldKey],
                      set: {
                        value: entry.value,
                        label: config.label,
                        templateField: config.templateField,
                        required: config.required,
                        source: "ADVISOR_INPUT",
                        sourceDocumentId: null,
                        sourcePageNumber: null,
                        sourceQuote: null,
                        confidence: null,
                        updatedBy: input.actor,
                        updatedAt: input.now,
                      },
                    });
                }

                await appendCaseEvents(tx, [
                  {
                    id: input.event.id,
                    claimId: input.claimId,
                    actor: input.actor,
                    type: "CLAIM_FORM_INPUT_SAVED",
                    payload: input.event.payload,
                    createdAt: input.event.createdAt,
                  },
                ]);

                await tx
                  .insert(jobs)
                  .values({
                    id: input.job.id,
                    claimId: input.claimId,
                    step: input.job.step,
                    payload: input.job.payload,
                    status: "PENDING",
                    attempts: 0,
                    maxAttempts: 3,
                    runAfter: input.now,
                    idempotencyKey: input.job.idempotencyKey,
                    createdAt: input.now,
                    updatedAt: input.now,
                  })
                  .onConflictDoNothing({ target: jobs.idempotencyKey });

                return { kind: "ok" } as const;
              }),
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({ resource: "Claim", id: input.claimId }),
            );
          }

          if (result.kind === "skip") {
            return { applied: false as const, reason: result.reason };
          }

          return { applied: true as const };
        }),

      enqueueFormFill: (input) =>
        Effect.gen(function* () {
          const result = yield* Effect.tryPromise({
            try: async () => {
              const [claimRow] = await db
                .select({ state: claims.state })
                .from(claims)
                .where(eq(claims.id, input.claimId))
                .for("update");

              if (claimRow === undefined) {
                return { kind: "not_found" } as const;
              }

              const guard = formGuard(claimRow.state);

              if (guard !== null) {
                return { kind: "skip" as const, reason: guard.reason };
              }

              await db
                .insert(jobs)
                .values({
                  id: input.job.id,
                  claimId: input.claimId,
                  step: input.job.step,
                  payload: input.job.payload,
                  status: "PENDING",
                  attempts: 0,
                  maxAttempts: 3,
                  runAfter: input.now,
                  idempotencyKey: input.job.idempotencyKey,
                  createdAt: input.now,
                  updatedAt: input.now,
                })
                .onConflictDoNothing({ target: jobs.idempotencyKey });

              return { kind: "ok" } as const;
            },
            catch: (cause) => new DatabaseError({ cause }),
          });

          if (result.kind === "not_found") {
            return yield* Effect.fail(
              new NotFoundError({ resource: "Claim", id: input.claimId }),
            );
          }

          if (result.kind === "skip") {
            return { applied: false as const, reason: result.reason };
          }

          return { applied: true as const };
        }),

      markFormFillFailed: (input) =>
        Effect.tryPromise({
          try: async () => {
            await db.transaction(async (tx) => {
              await appendCaseEvents(tx, [
                {
                  id: input.event.id,
                  claimId: input.claimId,
                  actor: "worker",
                  type: "CLAIM_FORM_FAILED",
                  payload: input.event.payload,
                  createdAt: input.event.createdAt,
                },
              ]);
            });
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),

      findClaimFormDocument: (input) =>
        Effect.tryPromise({
          try: async () => {
            const [row] = await db
              .select({
                id: documents.id,
                claimId: documents.claimId,
                filename: documents.filename,
                mime: documents.mime,
                sizeBytes: documents.sizeBytes,
                kind: documents.kind,
                storageKey: documents.storageKey,
              })
              .from(documents)
              .where(
                and(
                  eq(documents.id, input.documentId),
                  eq(documents.claimId, input.claimId),
                  eq(documents.kind, "CLAIM_FORM"),
                ),
              )
              .limit(1);

            return row ?? null;
          },
          catch: (cause) => new DatabaseError({ cause }),
        }),
    } satisfies ClaimFormRepositoryShape;
  }),
);
