import type {
  DocumentExtractionStatus,
  DocumentKind,
} from "./document";

export const CHECKLIST_ITEM_STATUSES = [
  "PRESENT",
  "MISSING",
  "INVALID",
  "NEEDS_REVIEW",
] as const;

export type ChecklistItemStatus = (typeof CHECKLIST_ITEM_STATUSES)[number];

export const CHECKLIST_ITEM_STATUS_LABELS = {
  PRESENT: "Present",
  MISSING: "Missing",
  INVALID: "Invalid",
  NEEDS_REVIEW: "Needs review",
} satisfies Record<ChecklistItemStatus, string>;

export function checklistItemStatusLabel(
  status: ChecklistItemStatus,
): string {
  return CHECKLIST_ITEM_STATUS_LABELS[status];
}

export type ChecklistAcceptedMime = "PDF" | "IMAGE" | "PDF_OR_IMAGE";

export type ChecklistItemConfig = {
  key: string;
  label: string;
  required: boolean;
  kinds: readonly DocumentKind[];
  filenameHints: readonly string[];
  acceptedMimes: ChecklistAcceptedMime;
  requiresText: boolean;
  allowMultiple: boolean;
  minCount: number;
  note: string | null;
};

export type ChecklistDocument = {
  id: string;
  kind: DocumentKind;
  filename: string;
  mime: string;
  extractionStatus: DocumentExtractionStatus;
};

export type ChecklistEvidence = {
  documentId: string;
  filename: string;
  kind: DocumentKind;
  mime: string;
};

export type ChecklistItemResult = {
  key: string;
  label: string;
  required: boolean;
  status: ChecklistItemStatus;
  detail: string | null;
  evidence: ChecklistEvidence | null;
};

export type ChecklistCounts = {
  present: number;
  missing: number;
  invalid: number;
  needsReview: number;
  required: number;
  requiredPresent: number;
};

export type ChecklistSummary = {
  counts: ChecklistCounts;
  requiredMissingKeys: string[];
  hasMissingRequired: boolean;
};

export function normalizeChecklistText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function filenameMatchesHints(
  hints: readonly string[],
  filename: string,
): boolean {
  const haystack = ` ${normalizeChecklistText(filename)} `;

  return hints.some((hint) => {
    const needle = normalizeChecklistText(hint);

    return needle.length > 0 && haystack.includes(` ${needle} `);
  });
}

function toEvidence(document: ChecklistDocument): ChecklistEvidence {
  return {
    documentId: document.id,
    filename: document.filename,
    kind: document.kind,
    mime: document.mime,
  };
}

function acceptsMime(item: ChecklistItemConfig, mime: string): boolean {
  if (item.acceptedMimes === "PDF") {
    return mime === "application/pdf";
  }

  if (item.acceptedMimes === "IMAGE") {
    return mime.startsWith("image/");
  }

  return mime === "application/pdf" || mime.startsWith("image/");
}

function invalidReason(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
): string | null {
  if (!acceptsMime(item, document.mime)) {
    return "The file type does not match this item.";
  }

  if (
    item.requiresText &&
    document.mime === "application/pdf" &&
    document.extractionStatus === "FAILED"
  ) {
    return "The PDF could not be read.";
  }

  return null;
}

function reviewReason(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
): string | null {
  if (
    item.requiresText &&
    document.mime === "application/pdf" &&
    document.extractionStatus === "PENDING"
  ) {
    return "Text extraction is pending.";
  }

  return null;
}

type MatchStrength = "STRONG" | "WEAK";

type ChecklistCandidate = {
  document: ChecklistDocument;
  strength: MatchStrength;
};

function matchStrength(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
): MatchStrength | null {
  if (item.kinds.includes(document.kind)) {
    return "STRONG";
  }

  if (item.key === "PHOTOS" && document.mime.startsWith("image/")) {
    return "STRONG";
  }

  if (
    document.kind === "OTHER" &&
    filenameMatchesHints(item.filenameHints, document.filename)
  ) {
    return "WEAK";
  }

  return null;
}

function missingDetail(item: ChecklistItemConfig): string | null {
  return item.note ?? (item.required ? null : "Optional for this claim.");
}

function presentResult(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
  detail: string | null,
): ChecklistItemResult {
  return {
    key: item.key,
    label: item.label,
    required: item.required,
    status: "PRESENT",
    detail,
    evidence: toEvidence(document),
  };
}

function reviewResult(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
  detail: string,
): ChecklistItemResult {
  return {
    key: item.key,
    label: item.label,
    required: item.required,
    status: "NEEDS_REVIEW",
    detail,
    evidence: toEvidence(document),
  };
}

function invalidResult(
  item: ChecklistItemConfig,
  document: ChecklistDocument,
  detail: string | null,
): ChecklistItemResult {
  return {
    key: item.key,
    label: item.label,
    required: item.required,
    status: "INVALID",
    detail: detail ?? "The document cannot be used.",
    evidence: toEvidence(document),
  };
}

function countDetail(item: ChecklistItemConfig, count: number): string {
  if (item.key === "PHOTOS") {
    return count === 1 ? "1 photo" : `${count} photos`;
  }

  return count === 1 ? "1 document" : `${count} documents`;
}

function evaluateItem(
  item: ChecklistItemConfig,
  documents: readonly ChecklistDocument[],
): ChecklistItemResult {
  const candidates = documents
    .map((document) => ({
      document,
      strength: matchStrength(item, document),
    }))
    .filter(
      (candidate): candidate is ChecklistCandidate =>
        candidate.strength !== null,
    );

  if (candidates.length === 0) {
    return {
      key: item.key,
      label: item.label,
      required: item.required,
      status: "MISSING",
      detail: missingDetail(item),
      evidence: null,
    };
  }

  const strong = candidates.filter(
    (candidate) => candidate.strength === "STRONG",
  );
  const weak = candidates.filter(
    (candidate) => candidate.strength === "WEAK",
  );
  const usableStrong = strong.filter(
    (candidate) => invalidReason(item, candidate.document) === null,
  );
  const usableWeak = weak.filter(
    (candidate) => invalidReason(item, candidate.document) === null,
  );

  if (item.allowMultiple) {
    const usable = [...usableStrong, ...usableWeak];

    if (usable.length === 0) {
      const first = candidates[0];

      return invalidResult(
        item,
        first.document,
        invalidReason(item, first.document),
      );
    }

    if (usable.length < item.minCount) {
      return reviewResult(
        item,
        usable[0].document,
        `Only ${countDetail(item, usable.length)} matched. Confirm the documents.`,
      );
    }

    return presentResult(
      item,
      usable[0].document,
      countDetail(item, usable.length),
    );
  }

  if (usableStrong.length > 0) {
    const first = usableStrong[0];
    const review = reviewReason(item, first.document);

    if (review !== null) {
      return reviewResult(item, first.document, review);
    }

    if (usableStrong.length > 1) {
      return reviewResult(
        item,
        first.document,
        "More than one document matches. Confirm the right one.",
      );
    }

    return presentResult(item, first.document, null);
  }

  if (usableWeak.length > 0) {
    return reviewResult(
      item,
      usableWeak[0].document,
      "Matched by filename. Confirm the document.",
    );
  }

  const first = candidates[0];

  return invalidResult(
    item,
    first.document,
    invalidReason(item, first.document),
  );
}

export function evaluateChecklist(
  config: readonly ChecklistItemConfig[],
  documents: readonly ChecklistDocument[],
): ChecklistItemResult[] {
  return config.map((item) => evaluateItem(item, documents));
}

export function summarizeChecklist(
  items: readonly Pick<
    ChecklistItemResult,
    "key" | "required" | "status"
  >[],
): ChecklistSummary {
  const counts: ChecklistCounts = {
    present: 0,
    missing: 0,
    invalid: 0,
    needsReview: 0,
    required: 0,
    requiredPresent: 0,
  };
  const requiredMissingKeys: string[] = [];

  for (const item of items) {
    if (item.status === "PRESENT") {
      counts.present += 1;
    } else if (item.status === "MISSING") {
      counts.missing += 1;
    } else if (item.status === "INVALID") {
      counts.invalid += 1;
    } else {
      counts.needsReview += 1;
    }

    if (item.required) {
      counts.required += 1;

      if (item.status === "PRESENT") {
        counts.requiredPresent += 1;
      } else {
        requiredMissingKeys.push(item.key);
      }
    }
  }

  return {
    counts,
    requiredMissingKeys,
    hasMissingRequired: counts.requiredPresent < counts.required,
  };
}

export function checklistFingerprint(
  items: readonly {
    key: string;
    required: boolean;
    status: ChecklistItemStatus;
    evidenceDocumentId: string | null;
    position: number;
  }[],
): string {
  return items
    .slice()
    .sort((left, right) => left.position - right.position)
    .map(
      (item) =>
        `${item.position}:${item.key}:${item.required ? "1" : "0"}:${item.status}:${item.evidenceDocumentId ?? "-"}`,
    )
    .join("|");
}
