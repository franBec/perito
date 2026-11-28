import { describe, expect, it } from "vitest";

import { documentKindEnum } from "@/db/domain-schema";
import { DOCUMENT_KINDS } from "@/features/claims/domain/document";

describe("document schema contract", () => {
  it("matches the domain document kinds", () => {
    expect(documentKindEnum.enumValues).toEqual([...DOCUMENT_KINDS]);
  });
});
