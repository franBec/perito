import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { DemoSeedDefinition } from "../../domain/demo-seed";

export type DemoSeedPayload = {
  definition: DemoSeedDefinition;
  statements: string[];
};

export interface DemoSeedSourceShape {
  load(): Effect.Effect<DemoSeedPayload, AppError>;
}

export class DemoSeedSource extends Context.Service<
  DemoSeedSource,
  DemoSeedSourceShape
>()("DemoSeedSource") {}
