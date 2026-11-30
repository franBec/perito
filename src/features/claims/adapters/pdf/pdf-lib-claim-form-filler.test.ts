import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { PDFDocument, StandardFonts } from "pdf-lib";

import { ClaimFormFillError } from "@/lib/errors";

import { ClaimFormFiller } from "../../application/ports/claim-form-filler";
import { CLAIM_FORM_TEMPLATE_VERSION } from "../../domain/claim-form";
import { buildClaimFormTemplate } from "./claim-form-template-builder";
import {
  PdfLibClaimFormFillerLive,
  sanitizeForStandardFont,
  wrapText,
} from "./pdf-lib-claim-form-filler";

const values = {
  policy_number: "AP-2024-88421",
  insured_name: "Marta Silva",
  nif: "999999990",
  plate: "AA-12-BB",
  event_date_time: "2026-01-12 14:30",
  event_place: "Avenida da Liberdade, Lisboa",
  description:
    "Colisão traseira com danos na frente do veículo. Condutor B sem lesões.",
  counterparty: "João Pereira — Opel Corsa",
  franquia: "300,00 EUR",
  documents_attached: "Apólice; 2 fotografias; Fatura; Declaração amigável",
};

async function filledTemplate(): Promise<Uint8Array> {
  const filler = await Effect.runPromise(
    Effect.gen(function* () {
      const service = yield* ClaimFormFiller;

      return yield* service.fill({
        templateBytes: yield* Effect.promise(() => buildClaimFormTemplate()),
        templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
        values,
      });
    }).pipe(Effect.provide(PdfLibClaimFormFillerLive)),
  );

  return filler;
}

describe("pdf-lib claim form filler", () => {
  it("fills and flattens every field", async () => {
    const bytes = await filledTemplate();
    const document = await PDFDocument.load(bytes);

    expect(document.getPageCount()).toBe(1);
    expect(document.getForm().getFields()).toHaveLength(0);

    const { extractText } = await import("unpdf");
    const { text } = await extractText(bytes, { mergePages: true });

    expect(text).toContain("AP-2024-88421");
    expect(text).toContain("AA-12-BB");
    expect(text).toContain("Colisão traseira");
    expect(text).toContain("999999990");
    expect(text).toContain("300,00 EUR");
  });

  it("rejects a template with a different version", async () => {
    const document = await PDFDocument.load(await buildClaimFormTemplate());

    document.setSubject("atlantica-auto-claim-form/v2");

    const bytes = await document.save();
    const error = await Effect.runPromise(
      Effect.gen(function* () {
        const service = yield* ClaimFormFiller;

        return yield* service.fill({
          templateBytes: bytes,
          templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
          values,
        });
      }).pipe(Effect.provide(PdfLibClaimFormFillerLive), Effect.flip),
    );

    expect(error).toBeInstanceOf(ClaimFormFillError);
    expect((error as ClaimFormFillError).reason).toBe("TEMPLATE_MISMATCH");
  });

  it("rejects a template that is missing a configured field", async () => {
    const document = await PDFDocument.load(await buildClaimFormTemplate());

    document
      .getForm()
      .getTextField("nif")
      .acroField.setPartialName("nif_renamed");

    const bytes = await document.save();
    const error = await Effect.runPromise(
      Effect.gen(function* () {
        const service = yield* ClaimFormFiller;

        return yield* service.fill({
          templateBytes: bytes,
          templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
          values,
        });
      }).pipe(Effect.provide(PdfLibClaimFormFillerLive), Effect.flip),
    );

    expect(error).toBeInstanceOf(ClaimFormFillError);
    expect((error as ClaimFormFillError).reason).toBe("TEMPLATE_MISMATCH");
  });

  it("sanitizes glyphs the standard font cannot encode", async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);

    expect(sanitizeForStandardFont("A — B ‘C’", font)).toBe("A - B 'C'");
  });

  it("wraps a long description and truncates with an ellipsis", async () => {
    const document = await PDFDocument.create();
    const font = await document.embedFont(StandardFonts.Helvetica);
    const wrapped = wrapText({
      text: "Colisão traseira ".repeat(40),
      font,
      maxWidth: 200,
      maxLines: 3,
    });

    expect(wrapped.split("\n")).toHaveLength(3);
    expect(wrapped.endsWith("…")).toBe(true);
  });
});
