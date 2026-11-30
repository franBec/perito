import { z } from "zod";

export const CLIENT_EMAIL_SUBJECT_MAX_LENGTH = 200;
export const CLIENT_EMAIL_BODY_MAX_LENGTH = 10_000;

export const CLIENT_EMAIL_SUBJECT_PREFIX = "Pedido de documentos — sinistro";

/**
 * Client-facing labels for checklist items. The claim page shows English
 * labels; the client email is PT-PT and never reuses them.
 */
export const CLIENT_EMAIL_ITEM_LABELS = {
  CLAIM_FORM: "o formulário de participação",
  FRIENDLY_STATEMENT:
    "a declaração amigável assinada por ambos os condutores",
  PHOTOS: "fotografias dos danos",
  ESTIMATE: "o orçamento ou a fatura da reparação",
  DRIVING_LICENSE: "a cópia da carta de condução",
  VEHICLE_REGISTRATION: "o documento único automóvel (DUA)",
  POLICY: "a cópia da apólice de seguro",
} as const satisfies Record<string, string>;

export function clientEmailItemLabel(key: string): string {
  return (
    CLIENT_EMAIL_ITEM_LABELS[
      key as keyof typeof CLIENT_EMAIL_ITEM_LABELS
    ] ?? "um documento adicional"
  );
}

export type ClientEmailMissingItem = {
  key: string;
  position: number;
};

export type ClientEmailDraft = {
  subject: string;
  body: string;
};

export function buildClientEmailDraft(input: {
  clientName: string;
  policyNumber: string | null;
  plate: string | null;
  missingItems: readonly ClientEmailMissingItem[];
}): ClientEmailDraft | null {
  const clientName = input.clientName.trim();

  if (clientName.length === 0 || input.missingItems.length === 0) {
    return null;
  }

  const ordered = [...input.missingItems].sort(
    (left, right) => left.position - right.position,
  );
  const plural = ordered.length > 1;
  const subject =
    input.policyNumber === null
      ? CLIENT_EMAIL_SUBJECT_PREFIX
      : `${CLIENT_EMAIL_SUBJECT_PREFIX} ${input.policyNumber}`;
  const intro =
    input.plate === null
      ? `No seguimento do sinistro, verificámos que ${plural ? "faltam os seguintes documentos" : "falta o seguinte documento"}:`
      : `No seguimento do sinistro relativo ao veículo com a matrícula ${input.plate}, verificámos que ${plural ? "faltam os seguintes documentos" : "falta o seguinte documento"}:`;
  const lines = ordered.map(
    (item) => `- ${clientEmailItemLabel(item.key)};`,
  );
  const body = [
    `Caro(a) ${clientName},`,
    "",
    intro,
    "",
    ...lines,
    "",
    "Agradecemos o envio em resposta a este email, para podermos dar seguimento ao processo.",
    "",
    "Com os melhores cumprimentos,",
    "Becvort Mediação de Seguros",
  ].join("\n");

  return { subject, body };
}

export const clientEmailPayloadSchema = z.object({
  to: z.email(),
  subject: z
    .string()
    .trim()
    .min(1, "Enter the email subject.")
    .max(
      CLIENT_EMAIL_SUBJECT_MAX_LENGTH,
      `The email subject must be ${CLIENT_EMAIL_SUBJECT_MAX_LENGTH} characters or fewer.`,
    ),
  body: z
    .string()
    .trim()
    .min(1, "Enter the email body.")
    .max(
      CLIENT_EMAIL_BODY_MAX_LENGTH,
      `The email body must be ${CLIENT_EMAIL_BODY_MAX_LENGTH} characters or fewer.`,
    ),
  missingItemKeys: z.array(z.string().min(1)).min(1),
});

export type ClientEmailPayload = z.infer<typeof clientEmailPayloadSchema>;

export const clientEmailMessageSchema = clientEmailPayloadSchema.pick({
  subject: true,
  body: true,
});

export type ClientEmailMessage = z.infer<typeof clientEmailMessageSchema>;
