import "server-only";

import { Layer } from "effect";

import { ClaimsRepositoryLive } from "@/features/claims/adapters/persistence/claims-repository";
import { DbLive } from "@/effect/services/db";

export const AppLayer = Layer.mergeAll(
  DbLive,
  ClaimsRepositoryLive.pipe(Layer.provide(DbLive)),
);
