export const DOCUMENT_KINDS = [
  "EMAIL",
  "POLICY",
  "CLAIM_FORM",
  "FRIENDLY_STATEMENT",
  "PHOTO",
  "INVOICE",
  "ESTIMATE",
  "DRIVING_LICENSE",
  "VEHICLE_REGISTRATION",
  "OTHER",
] as const;

export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_EXTRACTION_STATUSES = [
  "PENDING",
  "READY",
  "FAILED",
] as const;

export type DocumentExtractionStatus =
  (typeof DOCUMENT_EXTRACTION_STATUSES)[number];

export const DOCUMENT_KIND_LABELS = {
  EMAIL: "Email",
  POLICY: "Policy",
  CLAIM_FORM: "Claim form",
  FRIENDLY_STATEMENT: "Friendly statement",
  PHOTO: "Photo",
  INVOICE: "Invoice",
  ESTIMATE: "Estimate",
  DRIVING_LICENSE: "Driving licence",
  VEHICLE_REGISTRATION: "Vehicle registration",
  OTHER: "Other",
} satisfies Record<DocumentKind, string>;

export function documentKindLabel(kind: DocumentKind): string {
  return DOCUMENT_KIND_LABELS[kind];
}

export const UPLOAD_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
] as const;

export type UploadMime = (typeof UPLOAD_MIME_TYPES)[number];

export const MAX_PACKET_FILES = 4;

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;

function startsWith(data: Uint8Array, signature: readonly number[]): boolean {
  if (data.length < signature.length) {
    return false;
  }

  return signature.every((byte, index) => data[index] === byte);
}

export function sniffUploadMime(data: Uint8Array): UploadMime | null {
  if (startsWith(data, PDF_SIGNATURE)) {
    return "application/pdf";
  }

  if (startsWith(data, PNG_SIGNATURE)) {
    return "image/png";
  }

  if (startsWith(data, JPEG_SIGNATURE)) {
    return "image/jpeg";
  }

  return null;
}

export function extensionForMime(mime: UploadMime): "pdf" | "png" | "jpg" {
  switch (mime) {
    case "application/pdf":
      return "pdf";
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
  }
}

export function isAllowedUploadSize(bytes: number, maxBytes: number): boolean {
  return bytes > 0 && bytes <= maxBytes;
}
