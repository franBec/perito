import { describe, expect, it } from "vitest";

import { createSensitiveRedactor } from "./redaction";

const DEMO_TEXT =
  "Matrícula: AA-12-BB. NIF: 999999990. Email: marta.silva@example.test. Telefone: +351 900 000 001.";

describe("sensitive redaction", () => {
  it("redacts plate, NIF, email and phone and restores them", () => {
    const redactor = createSensitiveRedactor();
    const redacted = redactor.redact(DEMO_TEXT);

    expect(redacted).toContain("[[PLATE_1]]");
    expect(redacted).toContain("[[NIF_1]]");
    expect(redacted).toContain("[[EMAIL_1]]");
    expect(redacted).toContain("[[PHONE_1]]");
    expect(redacted).not.toContain("AA-12-BB");
    expect(redacted).not.toContain("999999990");
    expect(redacted).not.toContain("marta.silva@example.test");
    expect(redacted).not.toContain("+351 900 000 001");

    expect(redactor.restore(redacted)).toBe(DEMO_TEXT);
  });

  it("keeps dates and amounts unchanged", () => {
    const redactor = createSensitiveRedactor();
    const text =
      "Período: 01/01/2026 a 31/12/2026. Total: 1 250,00 EUR. Mão de obra: 450,00 EUR.";

    expect(redactor.redact(text)).toBe(text);
  });

  it("uses stable placeholders across pages", () => {
    const redactor = createSensitiveRedactor();

    expect(redactor.redact("Matrícula: AA-12-BB")).toBe(
      "Matrícula: [[PLATE_1]]",
    );
    expect(redactor.redact("Outra Matrícula: AA-12-BB")).toBe(
      "Outra Matrícula: [[PLATE_1]]",
    );
  });

  it("seeds known sensitive values", () => {
    const redactor = createSensitiveRedactor({
      plate: "AA-12-BB",
      nif: "999999990",
      email: "marta.silva@example.test",
      phone: "+351 900 000 001",
    });

    const redacted = redactor.redact(DEMO_TEXT);

    expect(redacted).toBe(
      "Matrícula: [[PLATE_1]]. NIF: [[NIF_1]]. Email: [[EMAIL_1]]. Telefone: [[PHONE_1]].",
    );
    expect(redactor.restore(redacted)).toBe(DEMO_TEXT);
  });
});
