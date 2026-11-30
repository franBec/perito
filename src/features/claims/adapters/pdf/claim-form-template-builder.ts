import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import {
  CLAIM_FORM_TEMPLATE_VERSION,
  type ClaimFormFieldKey,
} from "../../domain/claim-form";

export const CLAIM_FORM_PAGE_WIDTH = 595;
export const CLAIM_FORM_PAGE_HEIGHT = 842;

type FieldSpec = {
  key: ClaimFormFieldKey;
  name: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  multiline?: boolean;
};

const MARGIN = 48;
const COLUMN_WIDTH = 230;
const RIGHT_COLUMN_X = MARGIN + COLUMN_WIDTH + 32;
const FULL_WIDTH = COLUMN_WIDTH * 2 + 32;

export const CLAIM_FORM_FIELD_LAYOUT: readonly FieldSpec[] = [
  {
    key: "policyNumber",
    name: "policy_number",
    label: "N.º de apólice",
    x: MARGIN,
    y: 588,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "nif",
    name: "nif",
    label: "NIF",
    x: RIGHT_COLUMN_X,
    y: 588,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "insuredName",
    name: "insured_name",
    label: "Segurado(a)",
    x: MARGIN,
    y: 532,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "plate",
    name: "plate",
    label: "Matrícula",
    x: RIGHT_COLUMN_X,
    y: 532,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "franquia",
    name: "franquia",
    label: "Franquia",
    x: MARGIN,
    y: 476,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "eventDateTime",
    name: "event_date_time",
    label: "Data/hora do sinistro",
    x: RIGHT_COLUMN_X,
    y: 476,
    width: COLUMN_WIDTH,
    height: 22,
  },
  {
    key: "eventPlace",
    name: "event_place",
    label: "Local do sinistro",
    x: MARGIN,
    y: 420,
    width: FULL_WIDTH,
    height: 22,
  },
  {
    key: "description",
    name: "description",
    label: "Descrição",
    x: MARGIN,
    y: 296,
    width: FULL_WIDTH,
    height: 90,
    multiline: true,
  },
  {
    key: "counterparty",
    name: "counterparty",
    label: "Outro interveniente",
    x: MARGIN,
    y: 236,
    width: FULL_WIDTH,
    height: 22,
  },
  {
    key: "documentsAttached",
    name: "documents_attached",
    label: "Documentos anexos",
    x: MARGIN,
    y: 152,
    width: FULL_WIDTH,
    height: 50,
    multiline: true,
  },
];

/**
 * Builds the committed Atlântica claim form template. The same function feeds
 * `scripts/build-claim-form.ts` and the filler tests, so the AcroForm names can
 * never drift from the field config.
 */
export async function buildClaimFormTemplate(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle("Participação de Sinistro — Atlântica Seguros");
  document.setAuthor("Atlântica Seguros");
  document.setSubject(CLAIM_FORM_TEMPLATE_VERSION);
  document.setKeywords([CLAIM_FORM_TEMPLATE_VERSION]);
  document.setProducer("Perito");
  document.setCreator("Perito");

  const page = document.addPage([
    CLAIM_FORM_PAGE_WIDTH,
    CLAIM_FORM_PAGE_HEIGHT,
  ]);
  const form = document.getForm();

  page.drawText("Atlântica Seguros", {
    x: MARGIN,
    y: 790,
    size: 18,
    font: bold,
    color: rgb(0.1, 0.1, 0.1),
  });
  page.drawText("Participação de Sinistro — Automóvel (colisão)", {
    x: MARGIN,
    y: 766,
    size: 12,
    font: bold,
    color: rgb(0.15, 0.15, 0.15),
  });
  page.drawText(
    "Documento gerado pelo Perito a partir do processo. Pré-preenchimento para revisão do mediador.",
    {
      x: MARGIN,
      y: 746,
      size: 8,
      font: regular,
      color: rgb(0.35, 0.35, 0.35),
    },
  );

  for (const separatorY of [406, 230]) {
    page.drawLine({
      start: { x: MARGIN, y: separatorY },
      end: { x: CLAIM_FORM_PAGE_WIDTH - MARGIN, y: separatorY },
      thickness: 0.7,
      color: rgb(0.75, 0.75, 0.75),
    });
  }

  for (const spec of CLAIM_FORM_FIELD_LAYOUT) {
    page.drawText(spec.label, {
      x: spec.x,
      y: spec.y + spec.height + 5,
      size: 8,
      font: regular,
      color: rgb(0.4, 0.4, 0.4),
    });

    const field = form.createTextField(spec.name);

    if (spec.multiline === true) {
      field.enableMultiline();
    }

    field.addToPage(page, {
      x: spec.x,
      y: spec.y,
      width: spec.width,
      height: spec.height,
      borderWidth: 0.5,
      borderColor: rgb(0.6, 0.6, 0.6),
      backgroundColor: rgb(1, 1, 1),
    });
    field.setFontSize(9);
  }

  page.drawText(`Modelo: ${CLAIM_FORM_TEMPLATE_VERSION}`, {
    x: MARGIN,
    y: 90,
    size: 7,
    font: regular,
    color: rgb(0.45, 0.45, 0.45),
  });
  page.drawText(
    "Documento sintético de demonstração. Não substitui a assinatura do segurado.",
    {
      x: MARGIN,
      y: 76,
      size: 7,
      font: regular,
      color: rgb(0.45, 0.45, 0.45),
    },
  );

  return document.save();
}
