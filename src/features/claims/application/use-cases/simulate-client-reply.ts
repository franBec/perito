import { randomUUID } from "node:crypto";

import { Effect } from "effect";

import {
  InternalError,
  NotFoundError,
  ValidationError,
  type AppError,
} from "@/lib/errors";

import {
  isAllowedUploadSize,
  sniffUploadMime,
} from "../../domain/document";
import { ClaimsRepository } from "../ports/claims-repository";
import { ClientReplySource } from "../ports/client-reply-source";
import { DocumentStorage } from "../ports/document-storage";
import type { UploadLimits } from "./create-claim-from-packet";

const MIME_REJECTION_MESSAGE =
  "Only PDF, PNG and JPEG files are accepted.";

export type SimulateClientReplyResult =
  | { status: "ADDED"; documentId: string }
  | {
      status: "SKIPPED";
      reason: "NOT_AWAITING_REPLY" | "ALREADY_RECEIVED";
    };

export const simulateClientReply = Effect.fn("simulateClientReply")(
  function* (input: {
    claimId: string;
    actor: string;
    now: Date;
    limits: UploadLimits;
  }): Effect.fn.Return<
    SimulateClientReplyResult,
    AppError,
    ClaimsRepository | DocumentStorage | ClientReplySource
  > {
    const repository = yield* ClaimsRepository;
    const storage = yield* DocumentStorage;
    const source = yield* ClientReplySource;

    const loaded = yield* repository.loadForClientReply(input.claimId);

    if (loaded === null) {
      return yield* Effect.fail(
        new NotFoundError({ resource: "Claim", id: input.claimId }),
      );
    }

    if (loaded.claim.state !== "DOCS_PENDING") {
      return {
        status: "SKIPPED",
        reason: "NOT_AWAITING_REPLY",
      } as const;
    }

    if (loaded.hasFriendlyStatement) {
      return {
        status: "SKIPPED",
        reason: "ALREADY_RECEIVED",
      } as const;
    }

    const upload = yield* source.load();
    const sizeBytes = upload.data.byteLength;

    if (!isAllowedUploadSize(sizeBytes, input.limits.maxFileBytes)) {
      return yield* Effect.fail(
        new ValidationError({
          message: `"${upload.filename}" is larger than the per-file limit.`,
          fields: {
            files: [`"${upload.filename}" is larger than the per-file limit.`],
          },
        }),
      );
    }

    const mime = sniffUploadMime(upload.data);

    if (mime === null) {
      return yield* Effect.fail(
        new ValidationError({
          message: MIME_REJECTION_MESSAGE,
          fields: { files: [MIME_REJECTION_MESSAGE] },
        }),
      );
    }

    const documentId = randomUUID();
    const saved = yield* storage
      .save({
        claimId: input.claimId,
        documentId,
        mime,
        data: upload.data,
      })
      .pipe(
        Effect.catchEager((cause: AppError) =>
          Effect.fail(
            new InternalError({
              message: "Could not store the client reply",
              cause,
            }),
          ),
        ),
      );

    const outcome = yield* repository
      .addReplyDocument({
        claimId: input.claimId,
        documentId,
        filename: upload.filename,
        mime,
        sizeBytes,
        storageKey: saved.storageKey,
        now: input.now,
        event: {
          id: randomUUID(),
          actor: input.actor,
          type: "CLIENT_REPLY_RECEIVED",
          payload: {
            documentId,
            filename: upload.filename,
            kind: upload.kind,
            mime,
          },
          createdAt: input.now,
        },
        jobs: [
          {
            id: randomUUID(),
            step: "extract-document-pages",
            payload: { documentId },
            idempotencyKey: `extract-document-pages:${documentId}`,
          },
          {
            id: randomUUID(),
            step: "check-documents",
            payload: { claimId: input.claimId },
            idempotencyKey: `check-documents:${input.claimId}:reply:${documentId}`,
          },
        ],
      })
      .pipe(
        Effect.catchEager((cause: AppError) =>
          storage
            .remove([saved.storageKey])
            .pipe(Effect.andThen(Effect.fail(cause))),
        ),
      );

    if (outcome.status === "SKIPPED") {
      yield* storage.remove([saved.storageKey]);

      return outcome;
    }

    return { status: "ADDED", documentId } as const;
  },
);
