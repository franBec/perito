import { describe, expect, it } from "vitest";

import {
  DOCUMENT_PAGE_PREVIEW_LENGTH,
  classifyPdfError,
  documentPagePreview,
  extractionMessage,
  sanitizePageText,
} from "./extraction";

function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("PDF error classification", () => {
  it("classifies password errors as encrypted", () => {
    expect(
      classifyPdfError(namedError("PasswordException", "Password required.")),
    ).toBe("ENCRYPTED");
  });

  it("classifies invalid PDF errors as broken", () => {
    expect(
      classifyPdfError(
        namedError("InvalidPDFException", "Invalid PDF structure."),
      ),
    ).toBe("BROKEN");
  });

  it("classifies unknown values as broken", () => {
    expect(classifyPdfError(null)).toBe("BROKEN");
    expect(classifyPdfError("unexpected")).toBe("BROKEN");
    expect(classifyPdfError(new Error("boom"))).toBe("BROKEN");
  });
});

describe("extraction messages", () => {
  it("has a safe message for every failure reason", () => {
    expect(extractionMessage("ENCRYPTED")).toBe(
      "The PDF is password-protected.",
    );
    expect(extractionMessage("BROKEN")).toBe(
      "The PDF is broken or unreadable.",
    );
    expect(extractionMessage("UNSUPPORTED")).toBe(
      "Only PDF documents can be text-extracted.",
    );
    expect(extractionMessage("READ_FAILED")).toBe(
      "The stored file could not be read.",
    );
  });
});

describe("page text sanitizing", () => {
  it("strips NUL bytes", () => {
    expect(sanitizePageText("a\u0000b\u0000")).toBe("ab");
  });

  it("keeps other whitespace", () => {
    expect(sanitizePageText("line one\nline two")).toBe("line one\nline two");
  });
});

describe("document page preview", () => {
  it("keeps short text unchanged", () => {
    expect(documentPagePreview("short page")).toBe("short page");
  });

  it("truncates long text and appends an ellipsis", () => {
    const text = "a".repeat(DOCUMENT_PAGE_PREVIEW_LENGTH + 1);

    expect(documentPagePreview(text)).toBe(
      `${"a".repeat(DOCUMENT_PAGE_PREVIEW_LENGTH)}…`,
    );
  });
});
