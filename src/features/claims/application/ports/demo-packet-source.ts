import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { PreparedUpload } from "./document-storage";

export interface DemoPacketSourceShape {
  load(): Effect.Effect<PreparedUpload[], AppError>;
}

export class DemoPacketSource extends Context.Service<
  DemoPacketSource,
  DemoPacketSourceShape
>()("DemoPacketSource") {}
