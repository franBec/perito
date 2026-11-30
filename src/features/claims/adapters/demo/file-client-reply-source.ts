import { readFile } from "node:fs/promises";
import path from "node:path";

import { Effect, Layer } from "effect";

import { InternalError } from "@/lib/errors";

import {
  ClientReplySource,
  type ClientReplySourceShape,
} from "../../application/ports/client-reply-source";

const REPLY_FILENAME = "declaracao-amigavel.pdf";

export const FileClientReplySourceLive = Layer.succeed(ClientReplySource, {
  load: () =>
    Effect.tryPromise({
      try: async () => ({
        filename: REPLY_FILENAME,
        kind: "FRIENDLY_STATEMENT" as const,
        data: new Uint8Array(
          await readFile(
            path.join(process.cwd(), "assets", "demo-packet", REPLY_FILENAME),
          ),
        ),
      }),
      catch: (cause) =>
        new InternalError({
          message: "Could not read the demo client reply",
          cause,
        }),
    }),
} satisfies ClientReplySourceShape);
