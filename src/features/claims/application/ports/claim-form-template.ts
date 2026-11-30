import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

export type ClaimFormTemplate = {
  version: string;
  bytes: Uint8Array;
};

export interface ClaimFormTemplateShape {
  load(): Effect.Effect<ClaimFormTemplate, AppError>;
}

export class ClaimFormTemplateSource extends Context.Service<
  ClaimFormTemplateSource,
  ClaimFormTemplateShape
>()("ClaimFormTemplateSource") {}
