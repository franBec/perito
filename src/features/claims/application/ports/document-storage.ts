import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DocumentKind, UploadMime } from "../../domain/document";

export type PreparedUpload = {
  filename: string;
  data: Uint8Array;
  kind: DocumentKind;
};

export interface DocumentStorageShape {
  save(input: {
    claimId: string;
    documentId: string;
    mime: UploadMime;
    data: Uint8Array;
    storageKey?: string;
  }): Effect.Effect<{ storageKey: string }, AppError>;

  remove(storageKeys: readonly string[]): Effect.Effect<void, never>;

  /** Removes every stored upload whose top-level claim directory is not kept. */
  clearExcept(keepClaimIds: readonly string[]): Effect.Effect<void, never>;

  read(storageKey: string): Effect.Effect<Uint8Array, AppError>;
}

export class DocumentStorage extends Context.Service<
  DocumentStorage,
  DocumentStorageShape
>()("DocumentStorage") {}
