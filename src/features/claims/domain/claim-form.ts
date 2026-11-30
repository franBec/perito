import type { ClaimFactField } from "./claim-facts";
import type { DocumentKind } from "./document";

/**
 * The committed AcroForm template under `assets/claim-form`.
 *
 * The template, the field config and the generated fill all share this version.
 * Bump it and regenerate the template when a field is added or renamed.
 */
export const CLAIM_FORM_TEMPLATE_VERSION = "atlantica-auto-claim-form/v1";

export const CLAIM_FORM_TEMPLATE_ASSET_PATH =
  "assets/claim-form/atlantica-auto-claim-form.pdf";

export const FORM_FIELD_SOURCES = [
  "FACTS",
  "POLICY_RECORD",
  "CLIENT",
  "COMPUTED",
  "ADVISOR_INPUT",
] as const;

export type FormFieldSource = (typeof FORM_FIELD_SOURCES)[number];

export const FORM_FIELD_SOURCE_LABELS = {
  FACTS: "Extracted fact",
  POLICY_RECORD: "Policy record",
  CLIENT: "Client record",
  COMPUTED: "Computed",
  ADVISOR_INPUT: "Advisor input",
} satisfies Record<FormFieldSource, string>;

export function formFieldSourceLabel(source: FormFieldSource): string {
  return FORM_FIELD_SOURCE_LABELS[source];
}

export const CLAIM_FORM_FIELD_KEYS = [
  "policyNumber",
  "insuredName",
  "nif",
  "plate",
  "eventDateTime",
  "eventPlace",
  "description",
  "counterparty",
  "franquia",
  "documentsAttached",
] as const;

export type ClaimFormFieldKey = (typeof CLAIM_FORM_FIELD_KEYS)[number];

export type ClaimFormFieldConfig = {
  key: ClaimFormFieldKey;
  label: string;
  templateField: string;
  required: boolean;
  maxLength: number;
  factField: ClaimFactField | null;
};

/**
 * Atlântica auto claim form fields.
 *
 * `factField` reads the citation-backed extraction. `required` blocks the claim
 * from reaching FORM_FILLED and therefore blocks submission. `counterparty` is
 * optional: a single-vehicle collision may not have one.
 */
export const ATLANTICA_AUTO_FORM_FIELDS = [
  {
    key: "policyNumber",
    label: "Policy number",
    templateField: "policy_number",
    required: true,
    maxLength: 60,
    factField: "policyNumber",
  },
  {
    key: "insuredName",
    label: "Insured name",
    templateField: "insured_name",
    required: true,
    maxLength: 120,
    factField: "insuredName",
  },
  {
    key: "nif",
    label: "NIF",
    templateField: "nif",
    required: true,
    maxLength: 20,
    factField: "nif",
  },
  {
    key: "plate",
    label: "Plate",
    templateField: "plate",
    required: true,
    maxLength: 20,
    factField: "plate",
  },
  {
    key: "eventDateTime",
    label: "Event date and time",
    templateField: "event_date_time",
    required: true,
    maxLength: 40,
    factField: "eventDate",
  },
  {
    key: "eventPlace",
    label: "Event place",
    templateField: "event_place",
    required: true,
    maxLength: 160,
    factField: "eventPlace",
  },
  {
    key: "description",
    label: "Description",
    templateField: "description",
    required: true,
    maxLength: 1200,
    factField: "description",
  },
  {
    key: "counterparty",
    label: "Other party",
    templateField: "counterparty",
    required: false,
    maxLength: 160,
    factField: "counterparty",
  },
  {
    key: "franquia",
    label: "Franquia",
    templateField: "franquia",
    required: true,
    maxLength: 40,
    factField: null,
  },
  {
    key: "documentsAttached",
    label: "Documents attached",
    templateField: "documents_attached",
    required: true,
    maxLength: 400,
    factField: null,
  },
] as const satisfies readonly ClaimFormFieldConfig[];

export const CLAIM_FORM_TEMPLATE_FIELDS = ATLANTICA_AUTO_FORM_FIELDS.map(
  (field) => field.templateField,
);

export function claimFormFieldConfig(
  key: ClaimFormFieldKey,
): ClaimFormFieldConfig {
  const found = ATLANTICA_AUTO_FORM_FIELDS.find((field) => field.key === key);

  if (found === undefined) {
    throw new Error(`Unknown claim form field ${key}`);
  }

  return found;
}

export function isClaimFormFieldKey(value: string): value is ClaimFormFieldKey {
  return (CLAIM_FORM_FIELD_KEYS as readonly string[]).includes(value);
}

export type ClaimFormFactValue = {
  field: string;
  value: string | null;
  confidence: number;
  documentId: string | null;
  pageNumber: number | null;
  quote: string | null;
  documentFilename: string | null;
};

export type ClaimFormPolicyRecord = {
  policyNumber: string;
  plate: string;
  franquiaCents: number;
};

export type ClaimFormClientRecord = {
  name: string;
  nif: string | null;
};

export type ClaimFormDocumentRecord = {
  kind: DocumentKind;
  filename: string;
};

export type ClaimFormExistingField = {
  fieldKey: string;
  value: string | null;
  source: FormFieldSource;
  updatedBy?: string | null;
};

export type ClaimFormCitation = {
  documentId: string;
  documentFilename: string;
  pageNumber: number;
  quote: string;
};

export type BuiltClaimFormField = {
  key: ClaimFormFieldKey;
  label: string;
  templateField: string;
  value: string | null;
  required: boolean;
  source: FormFieldSource;
  citation: ClaimFormCitation | null;
  confidence: number | null;
  updatedBy: string | null;
  position: number;
  templateVersion: string;
};

export type BuiltClaimForm = {
  fields: BuiltClaimFormField[];
  values: Record<string, string>;
  missingRequiredKeys: ClaimFormFieldKey[];
  advisorInputKeys: ClaimFormFieldKey[];
};

const DOCUMENT_ATTACHMENT_LABELS: Partial<Record<DocumentKind, string>> = {
  POLICY: "Apólice",
  PHOTO: "fotografia",
  INVOICE: "Fatura",
  ESTIMATE: "Orçamento",
  FRIENDLY_STATEMENT: "Declaração amigável",
  DRIVING_LICENSE: "Carta de condução",
  VEHICLE_REGISTRATION: "DUA",
};

const ATTACHMENT_ORDER: readonly DocumentKind[] = [
  "POLICY",
  "FRIENDLY_STATEMENT",
  "INVOICE",
  "ESTIMATE",
  "PHOTO",
  "DRIVING_LICENSE",
  "VEHICLE_REGISTRATION",
];

function normalizeValue(value: string, maxLength: number): string | null {
  const collapsed = value.replace(/\s+/g, " ").trim();

  if (collapsed.length === 0) {
    return null;
  }

  return collapsed.length > maxLength
    ? `${collapsed.slice(0, maxLength - 1).trimEnd()}…`
    : collapsed;
}

export function formatFranquiaCents(cents: number): string {
  const euros = Math.trunc(cents / 100);
  const remainder = Math.abs(cents % 100)
    .toString()
    .padStart(2, "0");

  return `${euros},${remainder} EUR`;
}

export function claimFormDocumentsAttached(
  documents: readonly ClaimFormDocumentRecord[],
): string | null {
  const counts = new Map<DocumentKind, number>();

  for (const document of documents) {
    if (DOCUMENT_ATTACHMENT_LABELS[document.kind] === undefined) {
      continue;
    }

    counts.set(document.kind, (counts.get(document.kind) ?? 0) + 1);
  }

  const parts: string[] = [];

  for (const kind of ATTACHMENT_ORDER) {
    const count = counts.get(kind) ?? 0;

    if (count === 0) {
      continue;
    }

    const label = DOCUMENT_ATTACHMENT_LABELS[kind] ?? kind;

    parts.push(
      kind === "PHOTO"
        ? `${count} ${count === 1 ? label : `${label}s`}`
        : label,
    );
  }

  return parts.length === 0 ? null : parts.join("; ");
}

function fallbackValue(
  key: ClaimFormFieldKey,
  input: {
    policy: ClaimFormPolicyRecord | null;
    client: ClaimFormClientRecord | null;
    documents: readonly ClaimFormDocumentRecord[];
  },
): { value: string; source: FormFieldSource } | null {
  const { policy, client, documents } = input;

  switch (key) {
    case "policyNumber":
      return policy === null
        ? null
        : { value: policy.policyNumber, source: "POLICY_RECORD" };
    case "insuredName":
      return client === null ? null : { value: client.name, source: "CLIENT" };
    case "nif":
      return client?.nif == null
        ? null
        : { value: client.nif, source: "CLIENT" };
    case "plate":
      return policy === null
        ? null
        : { value: policy.plate, source: "POLICY_RECORD" };
    case "franquia":
      return policy === null
        ? null
        : {
            value: formatFranquiaCents(policy.franquiaCents),
            source: "POLICY_RECORD",
          };
    case "documentsAttached": {
      const value = claimFormDocumentsAttached(documents);

      return value === null ? null : { value, source: "COMPUTED" };
    }
    case "eventDateTime":
    case "eventPlace":
    case "description":
    case "counterparty":
      return null;
  }
}

/**
 * Deterministic precedence: an advisor edit wins, then the cited extraction,
 * then the stored record, then a computed value. A field with no value is an
 * advisor-input field, which is what the UI shows and what blocks submission.
 */
export function buildClaimFormFields(input: {
  facts: readonly ClaimFormFactValue[];
  policy: ClaimFormPolicyRecord | null;
  client: ClaimFormClientRecord | null;
  documents: readonly ClaimFormDocumentRecord[];
  existing: readonly ClaimFormExistingField[];
}): BuiltClaimForm {
  const factByField = new Map(input.facts.map((fact) => [fact.field, fact]));
  const existingByKey = new Map(
    input.existing.map((field) => [field.fieldKey, field]),
  );
  const fields: BuiltClaimFormField[] = [];

  for (const [position, config] of ATLANTICA_AUTO_FORM_FIELDS.entries()) {
    const existing = existingByKey.get(config.key);
    const advisorValue =
      existing?.source === "ADVISOR_INPUT"
        ? normalizeValue(existing.value ?? "", config.maxLength)
        : null;

    if (advisorValue !== null) {
      fields.push({
        key: config.key,
        label: config.label,
        templateField: config.templateField,
        value: advisorValue,
        required: config.required,
        source: "ADVISOR_INPUT",
        citation: null,
        confidence: null,
        updatedBy: existing?.updatedBy ?? null,
        position,
        templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
      });
      continue;
    }

    const fact =
      config.factField === null ? undefined : factByField.get(config.factField);
    const factValue =
      fact === undefined
        ? null
        : normalizeValue(fact.value ?? "", config.maxLength);

    if (
      fact !== undefined &&
      factValue !== null &&
      fact.documentId !== null &&
      fact.pageNumber !== null &&
      fact.quote !== null &&
      fact.documentFilename !== null
    ) {
      fields.push({
        key: config.key,
        label: config.label,
        templateField: config.templateField,
        value: factValue,
        required: config.required,
        source: "FACTS",
        citation: {
          documentId: fact.documentId,
          documentFilename: fact.documentFilename,
          pageNumber: fact.pageNumber,
          quote: fact.quote,
        },
        confidence: fact.confidence,
        updatedBy: null,
        position,
        templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
      });
      continue;
    }

    const fallback = fallbackValue(config.key, input);

    if (fallback !== null) {
      const value = normalizeValue(fallback.value, config.maxLength);

      if (value !== null) {
        fields.push({
          key: config.key,
          label: config.label,
          templateField: config.templateField,
          value,
          required: config.required,
          source: fallback.source,
          citation: null,
          confidence: null,
          updatedBy: null,
          position,
          templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
        });
        continue;
      }
    }

    fields.push({
      key: config.key,
      label: config.label,
      templateField: config.templateField,
      value: null,
      required: config.required,
      source: "ADVISOR_INPUT",
      citation: null,
      confidence: null,
      updatedBy: null,
      position,
      templateVersion: CLAIM_FORM_TEMPLATE_VERSION,
    });
  }

  const missingRequiredKeys = fields
    .filter((field) => field.required && field.value === null)
    .map((field) => field.key);
  const advisorInputKeys = fields
    .filter((field) => field.source === "ADVISOR_INPUT")
    .map((field) => field.key);
  const values: Record<string, string> = {};

  for (const field of fields) {
    values[field.templateField] = field.value ?? "";
  }

  return { fields, values, missingRequiredKeys, advisorInputKeys };
}

export function claimFormReadyForSubmission(input: {
  hasDocument: boolean;
  state: string;
  missingRequiredKeys: readonly string[];
}): boolean {
  return (
    input.hasDocument &&
    input.state === "FORM_FILLED" &&
    input.missingRequiredKeys.length === 0
  );
}

const EVENT_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

export type ClaimFormInputIssues = Record<string, string[]>;

/**
 * Validates advisor input before it reaches the repository. Only configured
 * field keys are accepted, values are capped per field, and the event date and
 * time must stay a date or a date plus a 24h time.
 */
export function claimFormInputIssues(
  values: Readonly<Record<string, string>>,
): ClaimFormInputIssues {
  const issues: ClaimFormInputIssues = {};

  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== "string") {
      issues[key] = ["Enter a text value."];
      continue;
    }

    if (!isClaimFormFieldKey(key)) {
      issues[key] = [`${key} is not a claim form field.`];
      continue;
    }

    const config = claimFormFieldConfig(key);
    const trimmed = value.trim();

    if (trimmed.length > config.maxLength) {
      issues[key] = [
        `${config.label} must be ${config.maxLength} characters or fewer.`,
      ];
      continue;
    }

    if (key === "eventDateTime" && trimmed.length > 0) {
      if (!EVENT_DATE_TIME_PATTERN.test(trimmed)) {
        issues[key] = [
          "Use a date (YYYY-MM-DD) with an optional time (HH:MM).",
        ];
      }
    }
  }

  return issues;
}

export function claimFormRelevantInputs(
  values: Readonly<Record<string, string>>,
): Array<{ key: ClaimFormFieldKey; value: string }> {
  return Object.entries(values).flatMap(([key, value]) => {
    if (!isClaimFormFieldKey(key)) {
      return [];
    }

    const trimmed = value.trim();

    return trimmed.length === 0 ? [] : [{ key, value: trimmed }];
  });
}
