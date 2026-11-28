import { describe, expect, it } from "vitest";

import {
  extensionForMime,
  isAllowedUploadSize,
  sniffUploadMime,
} from "./document";

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("upload document sniffing", () => {
  it("detects a PDF signature", () => {
    expect(sniffUploadMime(PDF)).toBe("application/pdf");
  });

  it("detects a PNG signature", () => {
    expect(sniffUploadMime(PNG)).toBe("image/png");
  });

  it("detects a JPEG signature", () => {
    expect(sniffUploadMime(JPEG)).toBe("image/jpeg");
  });

  it("rejects text bytes", () => {
    expect(sniffUploadMime(new TextEncoder().encode("hello"))).toBeNull();
  });

  it("rejects truncated signatures", () => {
    expect(sniffUploadMime(PDF.slice(0, 4))).toBeNull();
    expect(sniffUploadMime(PNG.slice(0, 7))).toBeNull();
    expect(sniffUploadMime(JPEG.slice(0, 2))).toBeNull();
  });
});

describe("upload mime extensions", () => {
  it("maps every allowed mime to its extension", () => {
    expect(extensionForMime("application/pdf")).toBe("pdf");
    expect(extensionForMime("image/png")).toBe("png");
    expect(extensionForMime("image/jpeg")).toBe("jpg");
  });
});

describe("upload size", () => {
  it("rejects empty files", () => {
    expect(isAllowedUploadSize(0, 100)).toBe(false);
  });

  it("accepts files up to the limit", () => {
    expect(isAllowedUploadSize(1, 100)).toBe(true);
    expect(isAllowedUploadSize(100, 100)).toBe(true);
  });

  it("rejects files over the limit", () => {
    expect(isAllowedUploadSize(101, 100)).toBe(false);
  });
});
