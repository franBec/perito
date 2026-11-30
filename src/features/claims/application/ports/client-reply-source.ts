import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

import type { PreparedUpload } from "./document-storage";

/**
 * Demo-only source for the document the client sends back after the missing-doc
 * email. It is deliberately separate from the demo packet: the packet stays at
 * four files and `MAX_PACKET_FILES` stays 4.
 */
export interface ClientReplySourceShape {
  load(): Effect.Effect<PreparedUpload, AppError>;
}

export class ClientReplySource extends Context.Service<
  ClientReplySource,
  ClientReplySourceShape
>()("ClientReplySource") {}
