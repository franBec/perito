import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import { DemoResetRepository } from "../ports/demo-reset-repository";
import type { DemoResetCounts } from "../ports/demo-reset-repository";
import { DemoSeedSource } from "../ports/demo-seed-source";
import { DocumentStorage } from "../ports/document-storage";

/**
 * Restores the demo workspace: every non-eval claim and its children are
 * deleted, the seeded rows are re-created, and the seeded audit events are
 * appended through the hash-chain helper. Eval runs and eval claims stay.
 */
export const resetDemoData = Effect.fn("resetDemoData")(function* (input: {
  actor: string;
  now: Date;
}): Effect.fn.Return<
  DemoResetCounts,
  AppError,
  DemoResetRepository | DemoSeedSource | DocumentStorage
> {
  const repository = yield* DemoResetRepository;
  const source = yield* DemoSeedSource;
  const storage = yield* DocumentStorage;

  const seed = yield* source.load();
  const evalClaimIds = yield* repository.listEvalClaimIds();

  const counts = yield* repository.reset({
    statements: seed.statements,
    definition: seed.definition,
    actor: input.actor,
    now: input.now,
  });

  yield* storage.clearExcept(evalClaimIds);

  return counts;
});
