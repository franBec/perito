import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DemoSeedDefinition } from "../../domain/demo-seed";

export type DemoResetCounts = {
  claimsDeleted: number;
  documentsDeleted: number;
  evalClaimsKept: number;
};

export type DemoResetInput = {
  statements: string[];
  definition: DemoSeedDefinition;
  actor: string;
  now: Date;
};

export interface DemoResetRepositoryShape {
  listEvalClaimIds(): Effect.Effect<string[], AppError>;
  reset(input: DemoResetInput): Effect.Effect<DemoResetCounts, AppError>;
}

export class DemoResetRepository extends Context.Service<
  DemoResetRepository,
  DemoResetRepositoryShape
>()("DemoResetRepository") {}
