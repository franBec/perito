import { Context, type Effect } from "effect";

import type { AppError } from "@/lib/errors";

export type OutboundEmail = {
  to: string;
  subject: string;
  body: string;
  idempotencyKey: string;
};

export type EmailSendReceipt = {
  providerMessageId: string;
};

export interface EmailGatewayShape {
  send(email: OutboundEmail): Effect.Effect<EmailSendReceipt, AppError>;
}

export class EmailGateway extends Context.Service<
  EmailGateway,
  EmailGatewayShape
>()("EmailGateway") {}
