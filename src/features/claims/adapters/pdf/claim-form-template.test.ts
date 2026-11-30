import { readFile } from "node:fs/promises";
import path from "node:path";

import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";

import {
  CLAIM_FORM_TEMPLATE_ASSET_PATH,
  CLAIM_FORM_TEMPLATE_FIELDS,
  CLAIM_FORM_TEMPLATE_VERSION,
} from "../../domain/claim-form";

describe("claim form template asset", () => {
  it("carries the configured AcroForm fields and version", async () => {
    const bytes = await readFile(
      path.join(process.cwd(), CLAIM_FORM_TEMPLATE_ASSET_PATH),
    );
    const document = await PDFDocument.load(bytes);
    const fieldNames = document
      .getForm()
      .getFields()
      .map((field) => field.getName())
      .sort();

    expect(document.getSubject()).toBe(CLAIM_FORM_TEMPLATE_VERSION);
    expect(document.getPageCount()).toBe(1);
    expect(fieldNames).toEqual([...CLAIM_FORM_TEMPLATE_FIELDS].sort());
  });
});
