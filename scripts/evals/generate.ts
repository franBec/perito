import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

import type {
  EvalCaseSpec,
  EvalIdentity,
  EvalPacketFile,
} from "../../src/features/evals/domain/dataset";
import { DAMAGE_FRONT_PNG } from "../lib/synthetic-images";

const FIXED_DATE = new Date("2026-01-01T00:00:00.000Z");

function makeWriter(
  page: ReturnType<PDFDocument["addPage"]>,
  regular: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  bold: Awaited<ReturnType<PDFDocument["embedFont"]>>,
) {
  let cursor = 790;

  return (text: string, size = 11, heavy = false) => {
    page.drawText(text, {
      x: 56,
      y: cursor,
      size,
      font: heavy ? bold : regular,
      color: rgb(0.1, 0.1, 0.1),
    });
    cursor -= size + 9;
  };
}

function applyMetadata(document: PDFDocument, title: string): void {
  document.setTitle(title);
  document.setAuthor("Atlântica Seguros");
  document.setCreator("Perito evals");
  document.setProducer("Perito evals");
  document.setCreationDate(FIXED_DATE);
  document.setModificationDate(FIXED_DATE);
}

async function buildPolicyPdf(input: {
  identity: EvalIdentity;
  policyNumber: string;
  withExclusion: boolean;
}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  applyMetadata(document, `Apólice ${input.policyNumber}`);

  const firstPage = document.addPage([595, 842]);
  const line = makeWriter(firstPage, regular, bold);
  const franquia = (input.identity.franquiaCents / 100).toFixed(0);

  line("Atlântica Seguros", 18, true);
  line("Apólice de seguro automóvel", 13, true);
  line("");
  line(`Número de apólice: ${input.policyNumber}`);
  line(`Segurada: ${input.identity.clientName}`);
  line(`NIF: ${input.identity.clientNif}`);
  line("Veículo: Renault Clio");
  line(`Matrícula: ${input.identity.plate}`);
  line("Cobertura: Colisão");
  line(`Franquia: ${franquia} EUR`);
  line("Período: 01/01/2026 a 31/12/2026");
  line("");
  line("Cláusula 4.2", 12, true);
  line(`A franquia de ${franquia} EUR aplica-se a cada sinistro de colisão.`);
  line("");
  line("Cláusula 5.1", 12, true);
  line("A segurada deve comunicar o sinistro no prazo de oito dias.");
  line("");
  line("Documento sintético para avaliação. Sem dados reais.");

  const secondPage = document.addPage([595, 842]);
  const next = makeWriter(secondPage, regular, bold);

  next("Condições gerais", 13, true);
  next("");

  if (input.withExclusion) {
    next("Cláusula 6.1", 12, true);
    next(
      "Excluem-se os danos causados por condutor sem carta de condução válida.",
    );
    next("");
  }

  next("Cláusula 8.1", 12, true);
  next(
    "Cobertura: o contrato cobre danos próprios por colisão em Portugal continental.",
  );
  next("");
  next("Documento sintético para avaliação. Sem dados reais.");

  return document.save();
}

async function buildInvoicePdf(input: {
  identity: EvalIdentity;
  withDescription: boolean;
}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  applyMetadata(document, "Fatura de reparação");

  const page = document.addPage([595, 842]);
  const line = makeWriter(page, regular, bold);

  line("Oficina Central de Lisboa", 18, true);
  line("Fatura 2026/001", 13, true);
  line("");
  line(`Cliente: ${input.identity.clientName}`);
  line(`Matrícula: ${input.identity.plate}`);

  if (input.withDescription) {
    line("Descrição: Reparação de carroçaria após colisão traseira.");
  } else {
    line("Descrição do serviço: Reparação de carroçaria após colisão.");
  }

  line("Mão de obra: 450,00 EUR");
  line("Peças: 800,00 EUR");
  line("Total: 1 250,00 EUR");
  line("IVA incluído à taxa legal em vigor.");
  line("");
  line("Documento sintético para avaliação. Sem dados reais.");

  return document.save();
}

async function buildFriendlyPdf(input: {
  identity: EvalIdentity;
  injury: "yes" | "no" | "none";
  description: string;
  eventDate: string | null;
  eventPlace: string | null;
  counterparty: string | null;
}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  applyMetadata(document, "Declaração Amigável de Acidente Automóvel");

  const page = document.addPage([595, 842]);
  const line = makeWriter(page, regular, bold);

  line("Declaração Amigável de Acidente Automóvel", 16, true);
  line("");

  if (input.eventDate !== null) {
    line(`Data do sinistro: ${input.eventDate}`);
  }

  if (input.eventPlace !== null) {
    line(`Local do sinistro: ${input.eventPlace}`);
  }

  if (input.counterparty !== null) {
    line(`Opositor: ${input.counterparty}`);
  }

  if (input.injury === "yes") {
    line("Lesão: Sim");
  } else if (input.injury === "no") {
    line("Lesão: Não");
  }

  line("");
  line("Condutor A", 12, true);
  line(`Nome: ${input.identity.clientName}`);
  line(`Matrícula: ${input.identity.plate}`);
  line("Veículo: Renault Clio");
  line("");
  line(`Descrição: ${input.description}`);
  line("");
  line("Documento sintético para avaliação. Sem dados reais.");

  return document.save();
}

function packetBytes(
  file: EvalPacketFile,
  spec: EvalCaseSpec,
): Promise<Uint8Array> | Uint8Array {
  if (file.template === "photo") {
    return Buffer.from(DAMAGE_FRONT_PNG, "base64");
  }

  if (file.template === "broken") {
    return new TextEncoder().encode("%PDF-1.7\n");
  }

  if (file.template === "policy") {
    return buildPolicyPdf({
      identity: spec.identity,
      policyNumber: file.policyNumber,
      withExclusion: file.withExclusion,
    });
  }

  if (file.template === "invoice") {
    return buildInvoicePdf({
      identity: spec.identity,
      withDescription: file.withDescription,
    });
  }

  return buildFriendlyPdf({
    identity: spec.identity,
    injury: file.injury,
    description: file.description,
    eventDate: file.eventDate,
    eventPlace: file.eventPlace,
    counterparty: file.counterparty,
  });
}

export function evalFixtureRoot(): string {
  return path.resolve("assets", "evals", "fixtures");
}

export async function buildEvalFixtures(
  cases: readonly EvalCaseSpec[],
  root: string = evalFixtureRoot(),
): Promise<string> {
  await rm(root, { recursive: true, force: true });

  for (const spec of cases) {
    const directory = path.join(root, spec.key);

    await mkdir(directory, { recursive: true });

    for (const file of spec.packet) {
      const bytes = await packetBytes(file, spec);

      await writeFile(path.join(directory, file.filename), bytes);
    }
  }

  return root;
}
