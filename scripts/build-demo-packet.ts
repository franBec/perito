import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const DAMAGE_FRONT_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAIAAAD6wG44AAAA+ElEQVR42u3RwQkAIAwAsY7jOI7Tsfvx7xIipQRugkusnRpcWABYgAVYgAVYgAUYsAALsAALsAALMGABFmABFmABblnV6RZgwAIswIABAwYMGDBgwIAFWIABAwYMGDBgwIABC7AAAwYMGDBgwIABAwYMWIAFGDBgwIABAwYMGLAACzBgwIABAwYMGDBgARZgAQYMGDBgwIABAwYswAIMGDBgwIABAwYMWIAFGDBgwIABAwYMGDAVwAIswIABAwYMGDBgwIAFWIABAwYMGDBgwIABC7AAAwYMGLCeBRiwAAuwAAuwAAswYAEWYAEWYAEWYMACLMACrK9d0Sn7ekWHmqwAAAAASUVORK5CYII=";

const DAMAGE_REAR_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAAB4CAIAAAD6wG44AAAA60lEQVR42u3RMREAMAgAMZR0RiKKqwMLzJC7V/CJeqnFhQWABViABViABViAAQuwAAuwAAuwAAMWYAEWYAEWYAEWYMACLMACLMACLMCABViABViABViAAQuwAAuwAAuwAAswYAEWYAEWYAEWYMACLMACLMACLMCAXQAswAIswAIswAIMWIAFWIAFWIAFGLAAC7AAC7AAawb8K5cFFTBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwAIMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAxbgGzXQuQKRS5fvNwAAAABJRU5ErkJggg==";

async function buildPolicyPdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);

  document.setTitle("Apólice AP-2024-88421");
  document.setAuthor("Atlântica Seguros");
  document.setSubject("Seguro automóvel - colisão");

  const page = document.addPage([595, 842]);
  let cursor = 790;

  const line = (text: string, size = 11, heavy = false) => {
    page.drawText(text, {
      x: 56,
      y: cursor,
      size,
      font: heavy ? bold : regular,
      color: rgb(0.1, 0.1, 0.1),
    });
    cursor -= size + 9;
  };

  line("Atlântica Seguros", 18, true);
  line("Apólice de seguro automóvel", 13, true);
  cursor -= 8;
  line("Número de apólice: AP-2024-88421");
  line("Segurada: Marta Silva");
  line("Veículo: Renault Clio");
  line("Matrícula: AA-12-BB");
  line("Cobertura: Colisão");
  line("Franquia: 300 EUR");
  line("Período: 01/01/2026 a 31/12/2026");
  cursor -= 10;
  line("Cláusula 4.2", 12, true);
  line("A franquia de 300 EUR aplica-se a cada sinistro de colisão.");
  cursor -= 6;
  line("Cláusula 5.1", 12, true);
  line("A segurada deve comunicar o sinistro no prazo de oito dias.");
  cursor -= 6;
  line("Documento sintético para demonstração. Sem dados reais.");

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
  let cursor = 790;

  const line = (text: string, size = 11, heavy = false) => {
    page.drawText(text, {
      x: 56,
      y: cursor,
      size,
      font: heavy ? bold : regular,
      color: rgb(0.1, 0.1, 0.1),
    });
    cursor -= size + 9;
  };

  line("Oficina Central de Lisboa", 18, true);
  line("Fatura 2026/001", 13, true);
  cursor -= 8;
  line("Cliente: Marta Silva");
  line("Matrícula: AA-12-BB");
  line("Descrição: Reparação de carroçaria após colisão");
  line("Mão de obra: 450,00 EUR");
  line("Peças: 800,00 EUR");
  line("Total: 1 250,00 EUR");
  line("IVA incluído à taxa legal em vigor.");
  cursor -= 10;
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

  const [policy, invoice] = await Promise.all([
    buildPolicyPdf(),
    buildInvoicePdf(),
  ]);

  await Promise.all([
    writeFile(path.join(outputDirectory, "policy.pdf"), policy),
    writeFile(path.join(outputDirectory, "invoice.pdf"), invoice),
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
