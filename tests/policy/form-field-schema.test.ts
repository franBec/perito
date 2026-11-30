import { describe, expect, it } from "vitest";

import { formFieldSourceEnum } from "@/db/form-schema";
import { FORM_FIELD_SOURCES } from "@/features/claims/domain/claim-form";

describe("form field schema contract", () => {
  it("matches the domain form field sources", () => {
    expect(formFieldSourceEnum.enumValues).toEqual([...FORM_FIELD_SOURCES]);
  });
});
