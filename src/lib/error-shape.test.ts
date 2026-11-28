import { describe, expect, it } from "vitest";

import { statusFor, toAppErrorShape } from "./error-shape";
import { DatabaseError, ValidationError } from "./errors";

describe("error shape", () => {
  it("maps validation errors to a 400 shape", () => {
    const error = new ValidationError({
      message: "Check the form.",
      fields: { password: ["Required."] },
    });

    const shape = toAppErrorShape(error, "trace-1");

    expect(shape).toMatchObject({
      code: "VALIDATION_FAILED",
      message: "Check the form.",
      fields: { password: ["Required."] },
      retryable: false,
      traceId: "trace-1",
    });
    expect(statusFor(shape.code)).toBe(400);
  });

  it("keeps the retryable flag on database errors", () => {
    const shape = toAppErrorShape(
      new DatabaseError({ cause: new Error("connection refused") }),
      "trace-2",
    );

    expect(shape.code).toBe("UPSTREAM_UNAVAILABLE");
    expect(shape.retryable).toBe(true);
    expect(shape.message).toBe("Database unavailable");
  });

  it("does not leak an unknown error", () => {
    const shape = toAppErrorShape(
      new Error("connection string postgres://secret"),
      "trace-3",
    );

    expect(shape.code).toBe("INTERNAL");
    expect(shape.message).not.toContain("postgres://");
    expect(shape.retryable).toBe(false);
  });
});
