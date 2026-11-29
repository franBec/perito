export const REDACTION_KINDS = ["NIF", "EMAIL", "PHONE", "PLATE"] as const;

export type RedactionKind = (typeof REDACTION_KINDS)[number];

export type SensitiveValues = {
  nif?: string | null;
  email?: string | null;
  phone?: string | null;
  plate?: string | null;
};

export type SensitiveRedactor = {
  redact(text: string): string;
  restore(text: string): string;
};

const PATTERNS: Record<RedactionKind, RegExp> = {
  EMAIL: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  NIF: /\b\d{9}\b/g,
  PLATE: /\b(?:[A-Z]{2}-\d{2}-[A-Z]{2}|\d{2}-[A-Z]{2}-\d{2})\b/gi,
  PHONE: /(?<!\d)(?:\+351[\s.-]?)?[236789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}(?!\d)/g,
};

const REDACTION_ORDER: readonly RedactionKind[] = [
  "EMAIL",
  "NIF",
  "PLATE",
  "PHONE",
];

const PLACEHOLDER_PATTERN = /\[\[(NIF|EMAIL|PHONE|PLATE)_(\d+)\]\]/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function createSensitiveRedactor(
  known: SensitiveValues = {},
): SensitiveRedactor {
  const values = new Map<string, string>();
  const placeholders = new Map<string, string>();
  const counters: Record<RedactionKind, number> = {
    NIF: 0,
    EMAIL: 0,
    PHONE: 0,
    PLATE: 0,
  };

  const placeholderFor = (kind: RedactionKind, value: string): string => {
    const key = `${kind}:${value}`;
    const existing = values.get(key);

    if (existing !== undefined) {
      return existing;
    }

    counters[kind] += 1;
    const placeholder = `[[${kind}_${counters[kind]}]]`;

    values.set(key, placeholder);
    placeholders.set(placeholder, value);

    return placeholder;
  };

  const knownValues: Array<[RedactionKind, string]> = [];

  for (const kind of REDACTION_ORDER) {
    const value = known[kind.toLowerCase() as Lowercase<RedactionKind>];

    if (typeof value === "string" && value.trim().length > 0) {
      knownValues.push([kind, value.trim()]);
      placeholderFor(kind, value.trim());
    }
  }

  const knownPattern =
    knownValues.length === 0
      ? null
      : new RegExp(
          knownValues
            .map(([, value]) => escapeRegExp(value))
            .sort((left, right) => right.length - left.length)
            .join("|"),
          "g",
        );

  const redact = (text: string): string => {
    let result = text;

    if (knownPattern !== null) {
      result = result.replace(knownPattern, (match) => {
        const entry = knownValues.find(([, value]) => value === match);

        return entry === undefined
          ? match
          : (values.get(`${entry[0]}:${entry[1]}`) ?? match);
      });
    }

    for (const kind of REDACTION_ORDER) {
      result = result.replace(PATTERNS[kind], (match) =>
        placeholderFor(kind, match),
      );
    }

    return result;
  };

  const restore = (text: string): string =>
    text.replace(
      PLACEHOLDER_PATTERN,
      (placeholder) => placeholders.get(placeholder) ?? placeholder,
    );

  return { redact, restore };
}
