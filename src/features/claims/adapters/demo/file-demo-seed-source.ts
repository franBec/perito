import { readFile } from "node:fs/promises";
import path from "node:path";

import { Effect, Layer } from "effect";

import { InternalError } from "@/lib/errors";

import {
  DemoSeedSource,
  type DemoSeedPayload,
  type DemoSeedSourceShape,
} from "../../application/ports/demo-seed-source";
import { demoSeedSchema, splitSeedStatements } from "../../domain/demo-seed";

const scriptRoot = path.join(process.cwd(), "scripts");

async function readScript(filename: string): Promise<string> {
  return readFile(path.join(scriptRoot, filename), "utf8");
}

export const FileDemoSeedSourceLive = Layer.succeed(DemoSeedSource, {
  load: () =>
    Effect.tryPromise({
      try: async (): Promise<DemoSeedPayload> => {
        const [definitionText, demoClaimSql, demoHandoverSql] =
          await Promise.all([
            readScript("demo-seed.json"),
            readScript("demo-claim.sql"),
            readScript("demo-handover.sql"),
          ]);

        const parsed = demoSeedSchema.safeParse(JSON.parse(definitionText));

        if (!parsed.success) {
          throw new Error("The demo seed definition is invalid.");
        }

        return {
          definition: parsed.data,
          statements: [
            ...splitSeedStatements(demoClaimSql),
            ...splitSeedStatements(demoHandoverSql),
          ],
        };
      },
      catch: (cause) =>
        new InternalError({
          message: "Could not read the demo seed files",
          cause,
        }),
    }),
} satisfies DemoSeedSourceShape);
