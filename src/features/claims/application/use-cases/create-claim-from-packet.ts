import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import { InternalError, ValidationError, type AppError } from "@/lib/errors";

import {
  MAX_PACKET_FILES,
  isAllowedUploadSize,
  sniffUploadMime,
  type UploadMime,
} from "../../domain/document";
import type { ClaimType } from "../../domain/claim";
import { ClaimsRepository } from "../ports/claims-repository";
import {
  DocumentStorage,
  type PreparedUpload,
} from "../ports/document-storage";

export type UploadLimits = {
  maxFileBytes: number;
  maxTotalBytes: number;
};

const MAX_SUBJECT_LENGTH = 200;
const MAX_BODY_LENGTH = 10_000;
const MAX_POLICY_NUMBER_LENGTH = 40;
const MIME_REJECTION_MESSAGE = "Only PDF, PNG and JPEG files are accepted.";

export const createClaimFromPacket = Effect.fn("createClaimFromPacket")(
  function* (input: {
    emailSubject: string;
    emailBody?: string;
    policyNumber?: string;
    files: PreparedUpload[];
    limits: UploadLimits;
    actor: string;
    now: Date;
    claimType?: ClaimType;
    isEval?: boolean;
  }): Effect.fn.Return<
    { id: string },
    AppError,
    ClaimsRepository | DocumentStorage
  > {
    const repository = yield* ClaimsRepository;
    const storage = yield* DocumentStorage;

    const emailSubject = input.emailSubject.trim();

    if (emailSubject.length === 0) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Enter the email subject.",
          fields: { emailSubject: ["Enter the email subject."] },
        }),
      );
    }

    if (emailSubject.length > MAX_SUBJECT_LENGTH) {
      return yield* Effect.fail(
        new ValidationError({
          message: `The email subject must be ${MAX_SUBJECT_LENGTH} characters or fewer.`,
          fields: {
            emailSubject: [
              `The email subject must be ${MAX_SUBJECT_LENGTH} characters or fewer.`,
            ],
          },
        }),
      );
    }

    const emailBody = input.emailBody ?? "";

    if (emailBody.length > MAX_BODY_LENGTH) {
      return yield* Effect.fail(
        new ValidationError({
          message: `The email body must be ${MAX_BODY_LENGTH} characters or fewer.`,
          fields: {
            emailBody: [
              `The email body must be ${MAX_BODY_LENGTH} characters or fewer.`,
            ],
          },
        }),
      );
    }

    const policyNumber = input.policyNumber?.trim() || undefined;

    if (
      policyNumber !== undefined &&
      policyNumber.length > MAX_POLICY_NUMBER_LENGTH
    ) {
      return yield* Effect.fail(
        new ValidationError({
          message: `The policy number must be ${MAX_POLICY_NUMBER_LENGTH} characters or fewer.`,
          fields: {
            policyNumber: [
              `The policy number must be ${MAX_POLICY_NUMBER_LENGTH} characters or fewer.`,
            ],
          },
        }),
      );
    }

    if (input.files.length === 0) {
      return yield* Effect.fail(
        new ValidationError({
          message: "Add at least one file.",
          fields: { files: ["Add at least one file."] },
        }),
      );
    }

    if (input.files.length > MAX_PACKET_FILES) {
      return yield* Effect.fail(
        new ValidationError({
          message: `Attach at most ${MAX_PACKET_FILES} files.`,
          fields: { files: [`Attach at most ${MAX_PACKET_FILES} files.`] },
        }),
      );
    }

    for (const file of input.files) {
      if (
        !isAllowedUploadSize(file.data.byteLength, input.limits.maxFileBytes)
      ) {
        return yield* Effect.fail(
          new ValidationError({
            message: `"${file.filename}" is larger than the per-file limit.`,
            fields: {
              files: [`"${file.filename}" is larger than the per-file limit.`],
            },
          }),
        );
      }
    }

    const totalBytes = input.files.reduce(
      (sum, file) => sum + file.data.byteLength,
      0,
    );

    if (totalBytes > input.limits.maxTotalBytes) {
      return yield* Effect.fail(
        new ValidationError({
          message: "The uploaded files are too large in total.",
          fields: { files: ["The uploaded files are too large in total."] },
        }),
      );
    }

    const prepared: Array<{
      filename: string;
      mime: UploadMime;
      data: Uint8Array;
      kind: PreparedUpload["kind"];
      sizeBytes: number;
    }> = [];

    for (const file of input.files) {
      const mime = sniffUploadMime(file.data);

      if (mime === null) {
        return yield* Effect.fail(
          new ValidationError({
            message: MIME_REJECTION_MESSAGE,
            fields: { files: [MIME_REJECTION_MESSAGE] },
          }),
        );
      }

      prepared.push({
        filename: file.filename,
        mime,
        data: file.data,
        kind: file.kind,
        sizeBytes: file.data.byteLength,
      });
    }

    const claimId = randomUUID();
    const documentIds = prepared.map(() => randomUUID());
    const savedKeys: string[] = [];
    const documents: Array<{
      id: string;
      kind: PreparedUpload["kind"];
      filename: string;
      mime: UploadMime;
      sizeBytes: number;
      storageKey: string;
    }> = [];

    for (const [index, file] of prepared.entries()) {
      const documentId = documentIds[index];

      const saved = yield* storage
        .save({
          claimId,
          documentId,
          mime: file.mime,
          data: file.data,
        })
        .pipe(
          Effect.catchEager((cause: AppError) =>
            storage.remove(savedKeys).pipe(
              Effect.andThen(
                Effect.fail(
                  new InternalError({
                    message: "Could not store the packet",
                    cause,
                  }),
                ),
              ),
            ),
          ),
        );

      savedKeys.push(saved.storageKey);
      documents.push({
        id: documentId,
        kind: file.kind,
        filename: file.filename,
        mime: file.mime,
        sizeBytes: file.sizeBytes,
        storageKey: saved.storageKey,
      });
    }

    const jobs: Array<{
      id: string;
      step: "extract-document-pages";
      payload: { documentId: string };
      idempotencyKey: string;
    }> = [];

    for (const document of documents) {
      if (document.mime === "application/pdf") {
        jobs.push({
          id: randomUUID(),
          step: "extract-document-pages",
          payload: { documentId: document.id },
          idempotencyKey: `extract-document-pages:${document.id}`,
        });
      }
    }

    return yield* repository
      .createWithDocuments({
        claim: {
          id: claimId,
          claimType: input.claimType ?? "AUTO_COLLISION",
          isEval: input.isEval ?? false,
          summary: emailSubject,
          now: input.now,
        },
        documents,
        event: {
          id: randomUUID(),
          actor: input.actor,
          type: "CLAIM_RECEIVED",
          payload: {
            state: "RECEIVED",
            emailSubject,
            emailBody,
            policyNumber: policyNumber ?? null,
            documents: documents.map((document) => ({
              id: document.id,
              filename: document.filename,
              kind: document.kind,
              mime: document.mime,
              sizeBytes: document.sizeBytes,
            })),
          },
          now: input.now,
        },
        jobs,
      })
      .pipe(
        Effect.catchEager((error: AppError) =>
          storage.remove(savedKeys).pipe(Effect.andThen(Effect.fail(error))),
        ),
      );
  },
);
