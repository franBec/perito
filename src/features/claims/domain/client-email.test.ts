import { describe, expect, it } from "vitest";

import { ATLANTICA_AUTO_CHECKLIST } from "./checklists/atlantica-auto";
import {
  CLIENT_EMAIL_ITEM_LABELS,
  buildClientEmailDraft,
  clientEmailPayloadSchema,
} from "./client-email";

const missingFriendlyStatement = [
  { key: "FRIENDLY_STATEMENT", position: 1 },
];

describe("client email labels", () => {
  it("covers every checklist item key in PT-PT", () => {
    for (const item of ATLANTICA_AUTO_CHECKLIST) {
      expect(CLIENT_EMAIL_ITEM_LABELS).toHaveProperty(item.key);
      expect(
        CLIENT_EMAIL_ITEM_LABELS[
          item.key as keyof typeof CLIENT_EMAIL_ITEM_LABELS
        ].length,
      ).toBeGreaterThan(0);
    }
  });
});

describe("buildClientEmailDraft", () => {
  it("builds a PT-PT request for one missing document", () => {
    const draft = buildClientEmailDraft({
      clientName: "Marta Silva",
      policyNumber: "AP-2024-88421",
      plate: "AA-12-BB",
      missingItems: missingFriendlyStatement,
    });

    expect(draft).not.toBeNull();
    expect(draft?.subject).toBe(
      "Pedido de documentos — sinistro AP-2024-88421",
    );
    expect(draft?.body).toContain("Caro(a) Marta Silva,");
    expect(draft?.body).toContain("matrícula AA-12-BB");
    expect(draft?.body).toContain("falta o seguinte documento:");
    expect(draft?.body).toContain(
      "- a declaração amigável assinada por ambos os condutores;",
    );
    expect(draft?.body).toContain("Becvort Mediação de Seguros");
  });

  it("uses the plural and orders items by position", () => {
    const draft = buildClientEmailDraft({
      clientName: "Marta Silva",
      policyNumber: "AP-2024-88421",
      plate: "AA-12-BB",
      missingItems: [
        { key: "PHOTOS", position: 2 },
        { key: "FRIENDLY_STATEMENT", position: 1 },
      ],
    });

    expect(draft?.body).toContain("faltam os seguintes documentos:");
    expect(draft?.body.indexOf("declaração amigável")).toBeLessThan(
      draft?.body.indexOf("fotografias dos danos") ?? -1,
    );
  });

  it("omits the policy number and plate when absent", () => {
    const draft = buildClientEmailDraft({
      clientName: "Marta Silva",
      policyNumber: null,
      plate: null,
      missingItems: missingFriendlyStatement,
    });

    expect(draft?.subject).toBe("Pedido de documentos — sinistro");
    expect(draft?.body).toContain("No seguimento do sinistro,");
  });

  it("returns null without a client name or missing items", () => {
    expect(
      buildClientEmailDraft({
        clientName: "  ",
        policyNumber: null,
        plate: null,
        missingItems: missingFriendlyStatement,
      }),
    ).toBeNull();
    expect(
      buildClientEmailDraft({
        clientName: "Marta Silva",
        policyNumber: null,
        plate: null,
        missingItems: [],
      }),
    ).toBeNull();
  });
});

describe("clientEmailPayloadSchema", () => {
  it("accepts a valid payload", () => {
    const parsed = clientEmailPayloadSchema.safeParse({
      to: "marta.silva@example.pt",
      subject: "Pedido de documentos",
      body: "Bom dia.",
      missingItemKeys: ["FRIENDLY_STATEMENT"],
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects empty subject, body and missing keys", () => {
    const parsed = clientEmailPayloadSchema.safeParse({
      to: "not-an-email",
      subject: " ",
      body: "",
      missingItemKeys: [],
    });

    expect(parsed.success).toBe(false);
  });
});
