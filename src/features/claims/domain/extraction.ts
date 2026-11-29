export type PdfFailureReason = "ENCRYPTED" | "BROKEN";

export type DocumentExtractionFailureReason =
  | PdfFailureReason
  | "UNSUPPORTED"
  | "READ_FAILED";

const EXTRACTION_MESSAGES: Record<DocumentExtractionFailureReason, string> = {
  ENCRYPTED: "The PDF is password-protected.",
  BROKEN: "The PDF is broken or unreadable.",
  UNSUPPORTED: "Only PDF documents can be text-extracted.",
  READ_FAILED: "The stored file could not be read.",
};

export function extractionMessage(
  reason: DocumentExtractionFailureReason,
): string {
  return EXTRACTION_MESSAGES[reason];
}

export function classifyPdfError(error: unknown): PdfFailureReason {
  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "PasswordException"
  ) {
    return "ENCRYPTED";
  }

  return "BROKEN";
}

export function sanitizePageText(text: string): string {
  return text.replace(/\u0000/g, "");
}
