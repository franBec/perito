import { readFile } from "node:fs/promises";
import path from "node:path";

import { Effect, Layer } from "effect";

import { InternalError } from "@/lib/errors";

import type { PreparedUpload } from "../../application/ports/document-storage";
import {
  DemoPacketSource,
  type DemoPacketSourceShape,
} from "../../application/ports/demo-packet-source";
import type { DocumentKind } from "../../domain/document";

const DEMO_FILES: ReadonlyArray<{
  filename: string;
  kind: DocumentKind;
}> = [
  { filename: "policy.pdf", kind: "POLICY" },
  { filename: "damage-front.png", kind: "PHOTO" },
  { filename: "damage-rear.png", kind: "PHOTO" },
  { filename: "invoice.pdf", kind: "INVOICE" },
];

export const FileDemoPacketSourceLive = Layer.succeed(DemoPacketSource, {
  load: () =>
    Effect.tryPromise({
      try: async (): Promise<PreparedUpload[]> => {
        const directory = path.join(process.cwd(), "assets", "demo-packet");

        return Promise.all(
          DEMO_FILES.map(async ({ filename, kind }) => ({
            filename,
            kind,
            data: new Uint8Array(
              await readFile(path.join(directory, filename)),
            ),
          })),
        );
      },
      catch: (cause) =>
        new InternalError({
          message: "Could not read the demo packet",
          cause,
        }),
    }),
} satisfies DemoPacketSourceShape);
