import { Effect, Layer } from "effect";

import {
  EmailGateway,
  type EmailGatewayShape,
} from "../../application/ports/email-gateway";

/**
 * Mock delivery. No network, no database write: the durable outbox row is
 * written by the approval transaction. The provider id is deterministic so a
 * repeated approve cannot produce a second receipt.
 */
export const MockEmailGatewayLive = Layer.succeed(EmailGateway, {
  send: (email) =>
    Effect.succeed({ providerMessageId: `mock-${email.idempotencyKey}` }),
} satisfies EmailGatewayShape);
