import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

export type ClaimFormFillInput = {
  templateBytes: Uint8Array;
  templateVersion: string;
  values: Readonly<Record<string, string>>;
};

export interface ClaimFormFillerShape {
  fill(input: ClaimFormFillInput): Effect.Effect<Uint8Array, AppError>;
}

export class ClaimFormFiller extends Context.Service<
  ClaimFormFiller,
  ClaimFormFillerShape
>()("ClaimFormFiller") {}
