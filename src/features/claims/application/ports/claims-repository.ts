import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { ClaimDetail } from "../dto";

export interface ClaimsRepositoryShape {
  findDetailById(id: string): Effect.Effect<ClaimDetail | null, AppError>;
}

export class ClaimsRepository extends Context.Service<
  ClaimsRepository,
  ClaimsRepositoryShape
>()("ClaimsRepository") {}
