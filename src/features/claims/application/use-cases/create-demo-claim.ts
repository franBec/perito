import { Effect } from "effect";

import type { AppError } from "@/lib/errors";

import { ClaimsRepository } from "../ports/claims-repository";
import { DemoPacketSource } from "../ports/demo-packet-source";
import { DocumentStorage } from "../ports/document-storage";
import {
  createClaimFromPacket,
  type UploadLimits,
} from "./create-claim-from-packet";

const DEMO_EMAIL_SUBJECT = "Colisão na Avenida da Liberdade";
const DEMO_EMAIL_BODY =
  "Bom dia,\n\nA Marta Silva teve uma colisão com o Renault Clio, matrícula AA-12-BB, na Avenida da Liberdade. Segue a apólice, as fotografias dos danos e a fatura da reparação.\n\nObrigado.";
const DEMO_POLICY_NUMBER = "AP-2024-88421";

export const createDemoClaim = Effect.fn("createDemoClaim")(
  function* (
    actor: string,
    now: Date,
    limits: UploadLimits,
  ): Effect.fn.Return<
    { id: string },
    AppError,
    ClaimsRepository | DocumentStorage | DemoPacketSource
  > {
    const source = yield* DemoPacketSource;
    const files = yield* source.load();

    return yield* createClaimFromPacket({
      emailSubject: DEMO_EMAIL_SUBJECT,
      emailBody: DEMO_EMAIL_BODY,
      policyNumber: DEMO_POLICY_NUMBER,
      files,
      limits,
      actor,
      now,
    });
  },
);
