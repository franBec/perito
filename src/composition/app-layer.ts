import { Layer } from "effect";

import { ClaimsRepositoryLive } from "@/features/claims/adapters/persistence/claims-repository";
import { JobsRepositoryLive } from "@/features/jobs/adapters/persistence/jobs-repository";
import { DbLive } from "@/effect/services/db";

export const AppLayer = Layer.mergeAll(
  DbLive,
  ClaimsRepositoryLive.pipe(Layer.provide(DbLive)),
  JobsRepositoryLive.pipe(Layer.provide(DbLive)),
);
