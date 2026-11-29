import { readFile } from "node:fs/promises";
import path from "node:path";

import { PDFDocument, StandardFonts } from "pdf-lib";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { DocumentExtractionError } from "@/lib/errors";

import {
  PdfTextExtractor,
  type ExtractedPdf,
} from "../../application/ports/pdf-text-extractor";
import {
  UnpdfTextExtractorLive,
  extractPdfPages,
} from "./unpdf-text-extractor";

const demoPacketDirectory = path.resolve("assets", "demo-packet");

async function buildTwoPagePdf(): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);

  const first = document.addPage([300, 300]);
  first.drawText("First page text", { x: 20, y: 250, size: 14, font });

  const second = document.addPage([300, 300]);
  second.drawText("Second page text", { x: 20, y: 250, size: 14, font });

  return document.save();
}

function extractWithLayer(
  data: Uint8Array,
): Effect.Effect<ExtractedPdf, DocumentExtractionError> {
  return Effect.gen(function* () {
    const extractor = yield* PdfTextExtractor;

    return yield* extractor.extract(data);
  }).pipe(Effect.provide(UnpdfTextExtractorLive));
}

describe("unpdf text extraction", () => {
  it("splits a PDF into one entry per page", async () => {
    const pdf = await buildTwoPagePdf();

    const result = await extractPdfPages(pdf);

    expect(result.pageCount).toBe(2);
    expect(result.pages.map((page) => page.pageNumber)).toEqual([1, 2]);
    expect(result.pages[0]?.text).toContain("First page text");
    expect(result.pages[1]?.text).toContain("Second page text");
    expect(result.pages[0]?.charCount).toBe(result.pages[0]?.text.length);
  });

  it("extracts text from the demo policy", async () => {
    const data = new Uint8Array(
      await readFile(path.join(demoPacketDirectory, "policy.pdf")),
    );

    const result = await Effect.runPromise(extractWithLayer(data));

    expect(result.pageCount).toBe(2);
    expect(result.pages[0]?.text).toContain("Atlântica Seguros");
    expect(result.pages[0]?.text).toContain("AP-2024-88421");
    expect(result.pages[1]?.text).toContain("Cláusula 6.1");
  });

  it("classifies broken bytes as a broken PDF", async () => {
    const error = await Effect.runPromise(
      Effect.flip(extractWithLayer(new TextEncoder().encode("%PDF-1.7\n"))),
    );

    expect(error).toBeInstanceOf(DocumentExtractionError);
    expect(error.reason).toBe("BROKEN");
    expect(error.message).toBe("The PDF is broken or unreadable.");
  });
});
