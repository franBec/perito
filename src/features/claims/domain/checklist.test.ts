import { describe, expect, it } from "vitest";

import {
  ATLANTICA_AUTO_CHECKLIST,
} from "./checklists/atlantica-auto";
import {
  checklistFingerprint,
  evaluateChecklist,
  filenameMatchesHints,
  summarizeChecklist,
  type ChecklistDocument,
  type ChecklistItemResult,
} from "./checklist";

const policy: ChecklistDocument = {
  id: "doc-policy",
  kind: "POLICY",
  filename: "policy.pdf",
  mime: "application/pdf",
  extractionStatus: "READY",
};

const photoFront: ChecklistDocument = {
  id: "doc-photo-front",
  kind: "PHOTO",
  filename: "damage-front.png",
  mime: "image/png",
  extractionStatus: "PENDING",
};

const photoRear: ChecklistDocument = {
  id: "doc-photo-rear",
  kind: "PHOTO",
  filename: "damage-rear.png",
  mime: "image/png",
  extractionStatus: "PENDING",
};

const invoice: ChecklistDocument = {
  id: "doc-invoice",
  kind: "INVOICE",
  filename: "invoice.pdf",
  mime: "application/pdf",
  extractionStatus: "READY",
};

const friendlyStatement: ChecklistDocument = {
  id: "doc-friendly",
  kind: "FRIENDLY_STATEMENT",
  filename: "declaracao-amigavel.pdf",
  mime: "application/pdf",
  extractionStatus: "READY",
};

const demoDocuments = [policy, photoFront, photoRear, invoice];

function resultFor(
  items: readonly ChecklistItemResult[],
  key: string,
): ChecklistItemResult {
  const item = items.find((candidate) => candidate.key === key);

  if (item === undefined) {
    throw new Error(`Missing checklist item ${key}`);
  }

  return item;
}

describe("Atlântica auto checklist", () => {
  it("flags the demo packet only for the missing friendly statement", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, demoDocuments);

    expect(items).toHaveLength(7);
    expect(resultFor(items, "FRIENDLY_STATEMENT").status).toBe("MISSING");
    expect(resultFor(items, "FRIENDLY_STATEMENT").required).toBe(true);
    expect(resultFor(items, "POLICY").status).toBe("PRESENT");
    expect(resultFor(items, "POLICY").evidence?.documentId).toBe(policy.id);
    expect(resultFor(items, "PHOTOS").status).toBe("PRESENT");
    expect(resultFor(items, "PHOTOS").detail).toBe("2 photos");
    expect(resultFor(items, "ESTIMATE").status).toBe("PRESENT");
    expect(resultFor(items, "ESTIMATE").evidence?.documentId).toBe(
      invoice.id,
    );
    expect(resultFor(items, "CLAIM_FORM").required).toBe(false);
    expect(resultFor(items, "DRIVING_LICENSE").required).toBe(false);
    expect(resultFor(items, "VEHICLE_REGISTRATION").required).toBe(false);

    const summary = summarizeChecklist(items);

    expect(summary.counts.required).toBe(4);
    expect(summary.counts.requiredPresent).toBe(3);
    expect(summary.hasMissingRequired).toBe(true);
    expect(summary.requiredMissingKeys).toEqual(["FRIENDLY_STATEMENT"]);
  });

  it("is complete when every required item is present", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      ...demoDocuments,
      friendlyStatement,
    ]);
    const summary = summarizeChecklist(items);

    expect(resultFor(items, "FRIENDLY_STATEMENT").status).toBe("PRESENT");
    expect(summary.counts.requiredPresent).toBe(4);
    expect(summary.hasMissingRequired).toBe(false);
    expect(summary.requiredMissingKeys).toEqual([]);
  });

  it("does not count missing optional items as missing documents", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      ...demoDocuments,
      friendlyStatement,
    ]);
    const summary = summarizeChecklist(items);

    expect(resultFor(items, "CLAIM_FORM").status).toBe("MISSING");
    expect(resultFor(items, "DRIVING_LICENSE").status).toBe("MISSING");
    expect(resultFor(items, "VEHICLE_REGISTRATION").status).toBe("MISSING");
    expect(summary.hasMissingRequired).toBe(false);
  });

  it("marks a policy with the wrong file type as invalid", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      { ...policy, mime: "image/png", filename: "policy.png" },
      photoFront,
      invoice,
    ]);

    expect(resultFor(items, "POLICY").status).toBe("INVALID");
    expect(resultFor(items, "POLICY").detail).toBe(
      "The file type does not match this item.",
    );
  });

  it("marks a policy whose PDF extraction failed as invalid", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      { ...policy, extractionStatus: "FAILED" },
      photoFront,
      invoice,
    ]);

    expect(resultFor(items, "POLICY").status).toBe("INVALID");
    expect(resultFor(items, "POLICY").detail).toBe(
      "The PDF could not be read.",
    );
  });

  it("asks for review while policy text extraction is pending", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      { ...policy, extractionStatus: "PENDING" },
      photoFront,
      invoice,
    ]);

    expect(resultFor(items, "POLICY").status).toBe("NEEDS_REVIEW");
    expect(resultFor(items, "POLICY").detail).toBe(
      "Text extraction is pending.",
    );
  });

  it("asks for review when an unclassified filename is the only policy match", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      {
        id: "doc-other-policy",
        kind: "OTHER",
        filename: "apólice.pdf",
        mime: "application/pdf",
        extractionStatus: "READY",
      },
      photoFront,
      invoice,
    ]);

    expect(resultFor(items, "POLICY").status).toBe("NEEDS_REVIEW");
    expect(resultFor(items, "POLICY").detail).toBe(
      "Matched by filename. Confirm the document.",
    );
  });

  it("asks for review when more than one policy matches", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      policy,
      { ...policy, id: "doc-policy-copy", filename: "policy-copy.pdf" },
      photoFront,
      invoice,
    ]);

    expect(resultFor(items, "POLICY").status).toBe("NEEDS_REVIEW");
    expect(resultFor(items, "POLICY").detail).toBe(
      "More than one document matches. Confirm the right one.",
    );
  });

  it("accepts photos even when their extraction status is pending", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      policy,
      photoFront,
      photoRear,
      invoice,
    ]);

    expect(resultFor(items, "PHOTOS").status).toBe("PRESENT");
    expect(resultFor(items, "PHOTOS").detail).toBe("2 photos");
  });

  it("accepts an unclassified image as a photo by MIME", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      policy,
      {
        id: "doc-other-photo",
        kind: "OTHER",
        filename: "photo-1.png",
        mime: "image/png",
        extractionStatus: "PENDING",
      },
      invoice,
    ]);

    expect(resultFor(items, "PHOTOS").status).toBe("PRESENT");
    expect(resultFor(items, "PHOTOS").evidence?.documentId).toBe(
      "doc-other-photo",
    );
  });

  it("accepts both an estimate and an invoice for the budget item", () => {
    const estimate: ChecklistDocument = {
      id: "doc-estimate",
      kind: "ESTIMATE",
      filename: "orcamento.pdf",
      mime: "application/pdf",
      extractionStatus: "READY",
    };

    expect(
      resultFor(
        evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
          policy,
          photoFront,
          estimate,
        ]),
        "ESTIMATE",
      ).status,
    ).toBe("PRESENT");
    expect(
      resultFor(
        evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
          policy,
          photoFront,
          invoice,
        ]),
        "ESTIMATE",
      ).status,
    ).toBe("PRESENT");
  });

  it("ignores extra documents", () => {
    const baseline = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, demoDocuments);
    const withExtra = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, [
      ...demoDocuments,
      {
        id: "doc-extra",
        kind: "OTHER",
        filename: "notes.pdf",
        mime: "application/pdf",
        extractionStatus: "READY",
      },
    ]);

    expect(withExtra).toEqual(baseline);
  });

  it("keeps the configured order", () => {
    const items = evaluateChecklist(ATLANTICA_AUTO_CHECKLIST, demoDocuments);

    expect(items.map((item) => item.key)).toEqual(
      ATLANTICA_AUTO_CHECKLIST.map((item) => item.key),
    );
  });
});

describe("checklist filename matching", () => {
  it("matches normalized hints on token boundaries", () => {
    expect(filenameMatchesHints(["apolice"], "apólice.pdf")).toBe(true);
    expect(
      filenameMatchesHints(
        ["declaracao amigavel"],
        "declaracao-amigavel.pdf",
      ),
    ).toBe(true);
    expect(
      filenameMatchesHints(["carta de conducao"], "carta-de-conducao.pdf"),
    ).toBe(true);
    expect(filenameMatchesHints(["invoice"], "invoice.pdf")).toBe(true);
  });

  it("does not match a hint inside another word", () => {
    expect(filenameMatchesHints(["dua"], "duarte.pdf")).toBe(false);
    expect(filenameMatchesHints(["photo"], "photograph.pdf")).toBe(false);
  });
});

describe("checklist fingerprint", () => {
  const base = [
    {
      key: "POLICY",
      required: true,
      status: "PRESENT" as const,
      evidenceDocumentId: "doc-policy",
      position: 0,
    },
    {
      key: "PHOTOS",
      required: true,
      status: "PRESENT" as const,
      evidenceDocumentId: "doc-photo",
      position: 1,
    },
  ];

  it("is stable for the same items", () => {
    expect(checklistFingerprint(base)).toBe(checklistFingerprint([...base]));
  });

  it("changes when evidence changes", () => {
    expect(checklistFingerprint(base)).not.toBe(
      checklistFingerprint([
        { ...base[0], evidenceDocumentId: "doc-other" },
        base[1],
      ]),
    );
  });

  it("changes when position changes", () => {
    expect(checklistFingerprint(base)).not.toBe(
      checklistFingerprint([
        { ...base[0], position: 1 },
        { ...base[1], position: 0 },
      ]),
    );
  });
});
