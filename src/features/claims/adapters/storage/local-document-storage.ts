import {
  mkdir,
  readFile,
  readdir,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { Effect, Layer } from "effect";

import { env } from "@/lib/env";
import { InternalError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import { extensionForMime } from "../../domain/document";
import {
  DocumentStorage,
  type DocumentStorageShape,
} from "../../application/ports/document-storage";

const uploadRoot = path.resolve(env.UPLOAD_DIR);

function resolveStoragePath(storageKey: string): string {
  const target = path.resolve(uploadRoot, storageKey);
  const relative = path.relative(uploadRoot, target);

  if (
    relative.length === 0 ||
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`Storage key escapes the upload root: ${storageKey}`);
  }

  return target;
}

export const LocalDocumentStorageLive = Layer.succeed(DocumentStorage, {
  save: (input) =>
    Effect.tryPromise({
      try: async () => {
        const storageKey =
          input.storageKey ??
          `${input.claimId}/${input.documentId}.${extensionForMime(input.mime)}`;
        const target = resolveStoragePath(storageKey);

        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, input.data);

        return { storageKey };
      },
      catch: (cause) =>
        new InternalError({ message: "Could not store the packet", cause }),
    }),

  read: (storageKey) =>
    Effect.tryPromise({
      try: async () => {
        const target = resolveStoragePath(storageKey);

        return new Uint8Array(await readFile(target));
      },
      catch: (cause) =>
        new InternalError({
          message: "Could not read the stored file",
          cause,
        }),
    }),

  remove: (storageKeys) =>
    Effect.promise(async () => {
      for (const storageKey of storageKeys) {
        try {
          await unlink(resolveStoragePath(storageKey));
        } catch (cause) {
          if ((cause as NodeJS.ErrnoException).code !== "ENOENT") {
            logger.warn("Could not remove an uploaded file", {
              storageKey,
              cause,
            });
          }
        }
      }
    }),

  clearExcept: (keepClaimIds) =>
    Effect.promise(async () => {
      const keep = new Set(keepClaimIds);
      let entries: string[];

      try {
        entries = await readdir(uploadRoot);
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code !== "ENOENT") {
          logger.warn("Could not list the upload directory", { cause });
        }

        return;
      }

      for (const entry of entries) {
        if (keep.has(entry)) {
          continue;
        }

        try {
          await rm(resolveStoragePath(entry), { recursive: true, force: true });
        } catch (cause) {
          logger.warn("Could not clear an uploaded claim directory", {
            entry,
            cause,
          });
        }
      }
    }),
} satisfies DocumentStorageShape);
