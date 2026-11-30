import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const DAMAGE_FRONT_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAIAAAD6wG44AAAA+ElEQVR42u3RwQkAIAwAsY7jOI7Tsfvx7xIipQRugkusnRpcWABYgAVYgAVYgAUYsAALsAALsAALMGABFmABFmABblnV6RZgwAIswIABAwYMGDBgwIAFWIABAwYMGDBgwIABC7AAAwYMGDBgwIABAwYMWIAFGDBgwIABAwYMGLAACzBgwIABAwYMGDBgARZgAQYMGDBgwIABAwYswAIMGDBgwIABAwYMWIAFGDBgwIABAwYMGDAVwAIswIABAwYMGDBgwIAFWIABAwYMGDBgwIABC7AAAwYMGLCeBRiwAAuwAAuwAAswYAEWYAEWYAEWYMACLMACrK9d0Sn7ekWHmqwAAAAASUVORK5CYII=";

const DAMAGE_REAR_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAIAAAD6wG44AAAA60lEQVR42u3RMREAMAgAMZR0RiKKqwMLzJC7V/CJeqnFhQWABViABViABViAAQuwAAuwAAuwAAMWYAEWYAEWYAEWYMACLMACLMACLMCABViABViABViAAQuwAAuwAAuwAAswYAEWYAEWYAEWYMACLMACLMACLMCAXQAswAIswAIswAIMWIAFWIAFWIAFGLAAC7AAC7AAawb8K5cFFTBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwAIMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAxbgGzXQuQKRS5fvNwAAAABJRU5ErkJggg==";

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

async function buildPolicyPdf(input: {
  policyNumber: string;
  withClausesPage: boolean;
}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle(`Apólice ${input.policyNumber}`);
  document.setAuthor("Atlântica Seguros");
  document.setSubject("Seguro automóvel - colisão");

  const firstPage = document.addPage([595, 842]);
  const line = makeWriter(firstPage, regular, bold);

  line("Atlântica Seguros", 18, true);
  line("Apólice de seguro automóvel", 13, true);
  line("");
  line(`Número de apólice: ${input.policyNumber}`);
  line("Segurada: Marta Silva");
  line("Veículo: Renault Clio");
  line("Matrícula: AA-12-BB");
  line("Cobertura: Colisão");
  line("Franquia: 300 EUR");
  line("Período: 01/01/2026 a 31/12/2026");
  line("");
  line("Cláusula 4.2", 12, true);
  line("A franquia de 300 EUR aplica-se a cada sinistro de colisão.");
  line("");
  line("Cláusula 5.1", 12, true);
  line("A segurada deve comunicar o sinistro no prazo de oito dias.");
  line("");
  line("Documento sintético para demonstração. Sem dados reais.");

  if (input.withClausesPage) {
    const secondPage = document.addPage([595, 842]);
    const next = makeWriter(secondPage, regular, bold);

    next("Condições gerais", 13, true);
    next("");
    next("Cláusula 6.1", 12, true);
    next(
      "Excluem-se os danos causados por condutor sem carta de condução válida.",
    );
    next("");
    next("Cláusula 7.3", 12, true);
    next(
      "A segurada deve apresentar a declaração amigável assinada por ambos os condutores.",
    );
    next("");
    next("Cláusula 8.1", 12, true);
    next(
      "Cobertura territorial: o contrato cobre danos próprios em Portugal continental.",
    );
    next("");
    next("Documento sintético para demonstração. Sem dados reais.");
  }

  return document.save();
}

async function buildInvoicePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle("Fatura 2026/001");
  document.setAuthor("Oficina Central de Lisboa");
  document.setSubject("Reparação de carroçaria");

  const page = document.addPage([595, 842]);
  const line = makeWriter(page, regular, bold);

  line("Oficina Central de Lisboa", 18, true);
  line("Fatura 2026/001", 13, true);
  line("");
  line("Cliente: Marta Silva");
  line("Matrícula: AA-12-BB");
  line("Descrição: Reparação de carroçaria após colisão");
  line("Mão de obra: 450,00 EUR");
  line("Peças: 800,00 EUR");
  line("Total: 1 250,00 EUR");
  line("IVA incluído à taxa legal em vigor.");
  line("");
  line("Documento sintético para demonstração. Sem dados reais.");

  return document.save();
}

async function buildFriendlyStatementPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle("Declaração Amigável de Acidente Automóvel");
  document.setAuthor("Becvort Mediação de Seguros");
  document.setSubject("Colisão - documento sintético");

  const page = document.addPage([595, 842]);
  const line = makeWriter(page, regular, bold);

  line("Declaração Amigável de Acidente Automóvel", 16, true);
  line("");
  line("Data: 12/01/2026");
  line("Local: Avenida da Liberdade, Lisboa");
  line("");
  line("Condutor A", 12, true);
  line("Nome: Marta Silva");
  line("Matrícula: AA-12-BB");
  line("Veículo: Renault Clio");
  line("Assinatura: Marta Silva");
  line("");
  line("Condutor B", 12, true);
  line("Nome: João Pereira");
  line("Matrícula: 00-XX-00");
  line("Veículo: Opel Corsa");
  line("Assinatura: João Pereira");
  line("");
  line("Descrição: colisão traseira com danos na frente do veículo A.");
  line("");
  line("Documento sintético para demonstração. Sem dados reais.");

  return document.save();
}

async function main() {
  const outputDirectory = path.join(
    process.cwd(),
    "assets",
    "demo-packet",
  );

  await mkdir(outputDirectory, { recursive: true });

  const [policy, wrongPolicy, invoice, friendlyStatement] = await Promise.all([
    buildPolicyPdf({
      policyNumber: "AP-2024-88421",
      withClausesPage: true,
    }),
    buildPolicyPdf({
      policyNumber: "AP-2024-99999",
      withClausesPage: false,
    }),
    buildInvoicePdf(),
    buildFriendlyStatementPdf(),
  ]);

  await Promise.all([
    writeFile(path.join(outputDirectory, "policy.pdf"), policy),
    writeFile(path.join(outputDirectory, "invoice.pdf"), invoice),
    writeFile(
      path.join(outputDirectory, "policy-wrong-number.pdf"),
      wrongPolicy,
    ),
    writeFile(
      path.join(outputDirectory, "declaracao-amigavel.pdf"),
      friendlyStatement,
    ),
    writeFile(
      path.join(outputDirectory, "damage-front.png"),
      Buffer.from(DAMAGE_FRONT_PNG, "base64"),
    ),
    writeFile(
      path.join(outputDirectory, "damage-rear.png"),
      Buffer.from(DAMAGE_REAR_PNG, "base64"),
    ),
  ]);

  console.log(`Wrote the demo packet to ${outputDirectory}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
