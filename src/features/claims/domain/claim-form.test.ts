import { describe, expect, it } from "vitest";

import {
  ATLANTICA_AUTO_FORM_FIELDS,
  CLAIM_FORM_FIELD_KEYS,
  CLAIM_FORM_TEMPLATE_FIELDS,
  buildClaimFormFields,
  claimFormDocumentsAttached,
  claimFormInputIssues,
  claimFormReadyForSubmission,
  claimFormRelevantInputs,
  formatFranquiaCents,
  type ClaimFormFactValue,
} from "./claim-form";

function fact(
  field: string,
  value: string | null,
  overrides: Partial<ClaimFormFactValue> = {},
): ClaimFormFactValue {
  return {
    field,
    value,
    confidence: 95,
    documentId: value === null ? null : "document-1",
    pageNumber: value === null ? null : 1,
    quote: value === null ? null : "quoted line",
    documentFilename: value === null ? null : "policy.pdf",
    ...overrides,
  };
}

const policy = {
  policyNumber: "AP-2024-88421",
  plate: "AA-12-BB",
  franquiaCents: 30000,
};

const client = { name: "Marta Silva", nif: "999999990" };

const documents = [
  { kind: "POLICY" as const, filename: "policy.pdf" },
  { kind: "PHOTO" as const, filename: "front.png" },
  { kind: "PHOTO" as const, filename: "rear.png" },
  { kind: "INVOICE" as const, filename: "invoice.pdf" },
  { kind: "FRIENDLY_STATEMENT" as const, filename: "declaracao.pdf" },
];

function byKey(
  fields: ReturnType<typeof buildClaimFormFields>["fields"],
  key: string,
) {
  const field = fields.find((entry) => entry.key === key);

  if (field === undefined) {
    throw new Error(`missing field ${key}`);
  }

  return field;
}

describe("claim form field mapping", () => {
  it("prefers the cited extraction over the stored record", () => {
    const built = buildClaimFormFields({
      facts: [fact("plate", "BB-99-CC")],
      policy,
      client,
      documents,
      existing: [],
    });

    const plate = byKey(built.fields, "plate");

    expect(plate.value).toBe("BB-99-CC");
    expect(plate.source).toBe("FACTS");
    expect(plate.citation).toEqual({
      documentId: "document-1",
      documentFilename: "policy.pdf",
      pageNumber: 1,
      quote: "quoted line",
    });
    expect(plate.confidence).toBe(95);
  });

  it("falls back to the policy and client records", () => {
    const built = buildClaimFormFields({
      facts: [],
      policy,
      client,
      documents,
      existing: [],
    });

    expect(byKey(built.fields, "policyNumber")).toMatchObject({
      value: "AP-2024-88421",
      source: "POLICY_RECORD",
      citation: null,
    });
    expect(byKey(built.fields, "insuredName")).toMatchObject({
      value: "Marta Silva",
      source: "CLIENT",
    });
    expect(byKey(built.fields, "nif")).toMatchObject({
      value: "999999990",
      source: "CLIENT",
    });
    expect(byKey(built.fields, "franquia")).toMatchObject({
      value: "300,00 EUR",
      source: "POLICY_RECORD",
    });
    expect(byKey(built.fields, "documentsAttached").source).toBe("COMPUTED");
  });

  it("keeps an advisor edit over a later fact", () => {
    const built = buildClaimFormFields({
      facts: [fact("eventPlace", "Lisboa")],
      policy,
      client,
      documents,
      existing: [
        { fieldKey: "eventPlace", value: "Sintra", source: "ADVISOR_INPUT" },
      ],
    });

    expect(byKey(built.fields, "eventPlace")).toMatchObject({
      value: "Sintra",
      source: "ADVISOR_INPUT",
      citation: null,
    });
  });

  it("marks missing required fields as advisor input", () => {
    const built = buildClaimFormFields({
      facts: [fact("description", "Colisão traseira.")],
      policy,
      client,
      documents,
      existing: [],
    });

    expect(byKey(built.fields, "eventDateTime")).toMatchObject({
      value: null,
      source: "ADVISOR_INPUT",
      required: true,
    });
    expect(byKey(built.fields, "counterparty")).toMatchObject({
      value: null,
      required: false,
    });
    expect(built.missingRequiredKeys).toEqual([
      "eventDateTime",
      "eventPlace",
    ]);
    expect(built.advisorInputKeys).toEqual([
      "eventDateTime",
      "eventPlace",
      "counterparty",
    ]);
  });

  it("builds one template value per configured field", () => {
    const built = buildClaimFormFields({
      facts: [],
      policy,
      client,
      documents,
      existing: [],
    });

    expect(Object.keys(built.values).sort()).toEqual(
      [...CLAIM_FORM_TEMPLATE_FIELDS].sort(),
    );
    expect(built.values.policy_number).toBe("AP-2024-88421");
    expect(built.values.event_place).toBe("");
  });

  it("normalizes whitespace and caps long values", () => {
    const built = buildClaimFormFields({
      facts: [fact("description", `  Colisão   ${"frente ".repeat(400)}`)],
      policy,
      client,
      documents,
      existing: [],
    });
    const description = byKey(built.fields, "description");

    expect(description.value?.startsWith("Colisão frente")).toBe(true);
    expect(description.value?.length).toBeLessThanOrEqual(1200);
    expect(description.value?.endsWith("…")).toBe(true);
  });
});

describe("claim form helpers", () => {
  it("formats the franquia in euros with cents", () => {
    expect(formatFranquiaCents(30000)).toBe("300,00 EUR");
    expect(formatFranquiaCents(1)).toBe("0,01 EUR");
    expect(formatFranquiaCents(123456)).toBe("1234,56 EUR");
  });

  it("lists the attached documents in Portuguese", () => {
    expect(claimFormDocumentsAttached(documents)).toBe(
      "Apólice; Declaração amigável; Fatura; 2 fotografias",
    );
    expect(
      claimFormDocumentsAttached([{ kind: "CLAIM_FORM", filename: "form.pdf" }]),
    ).toBeNull();
    expect(
      claimFormDocumentsAttached([
        { kind: "VEHICLE_REGISTRATION", filename: "dua.pdf" },
      ]),
    ).toBe("DUA");
  });

  it("requires a document, all required fields and the filled state", () => {
    expect(
      claimFormReadyForSubmission({
        hasDocument: true,
        state: "FORM_FILLED",
        missingRequiredKeys: [],
      }),
    ).toBe(true);
    expect(
      claimFormReadyForSubmission({
        hasDocument: false,
        state: "FORM_FILLED",
        missingRequiredKeys: [],
      }),
    ).toBe(false);
    expect(
      claimFormReadyForSubmission({
        hasDocument: true,
        state: "COVERAGE_CHECKED",
        missingRequiredKeys: [],
      }),
    ).toBe(false);
    expect(
      claimFormReadyForSubmission({
        hasDocument: true,
        state: "FORM_FILLED",
        missingRequiredKeys: ["eventPlace"],
      }),
    ).toBe(false);
  });

  it("validates advisor input keys, lengths and the event date time", () => {
    expect(claimFormInputIssues({ eventPlace: "Lisboa" })).toEqual({});
    expect(claimFormInputIssues({ eventDateTime: "2026-01-12" })).toEqual({});
    expect(
      claimFormInputIssues({ eventDateTime: "2026-01-12 14:30" }),
    ).toEqual({});
    expect(claimFormInputIssues({ eventDateTime: "12/01/2026" })).toEqual({
      eventDateTime: ["Use a date (YYYY-MM-DD) with an optional time (HH:MM)."],
    });
    expect(claimFormInputIssues({ unknownField: "x" })).toEqual({
      unknownField: ["unknownField is not a claim form field."],
    });
    expect(
      claimFormInputIssues({ nif: "9".repeat(21) }).nif?.[0],
    ).toContain("20 characters or fewer");
    expect(
      claimFormInputIssues({ eventPlace: 42 as unknown as string }).eventPlace,
    ).toEqual(["Enter a text value."]);
  });

  it("drops empty advisor inputs", () => {
    expect(
      claimFormRelevantInputs({
        eventPlace: "Lisboa",
        eventDateTime: "   ",
      }),
    ).toEqual([{ key: "eventPlace", value: "Lisboa" }]);
  });

  it("keeps unique field keys and template names", () => {
    expect(new Set(CLAIM_FORM_FIELD_KEYS).size).toBe(
      CLAIM_FORM_FIELD_KEYS.length,
    );
    expect(new Set(CLAIM_FORM_TEMPLATE_FIELDS).size).toBe(
      CLAIM_FORM_TEMPLATE_FIELDS.length,
    );
    expect(ATLANTICA_AUTO_FORM_FIELDS.length).toBe(
      CLAIM_FORM_FIELD_KEYS.length,
    );
  });
});
