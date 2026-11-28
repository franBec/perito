import { describe, expect, it } from "vitest";

import {
  documentExtractionStatusEnum,
  documentKindEnum,
} from "@/db/domain-schema";
import {
  DOCUMENT_EXTRACTION_STATUSES,
  DOCUMENT_KINDS,
} from "@/features/claims/domain/document";

describe("document schema contract", () => {
  it("matches the domain document kinds", () => {
    expect(documentKindEnum.enumValues).toEqual([...DOCUMENT_KINDS]);
  });

  it("matches the domain extraction statuses", () => {
    expect(documentExtractionStatusEnum.enumValues).toEqual([
      ...DOCUMENT_EXTRACTION_STATUSES,
    ]);
  });
});
