import { expect, describe, it } from "vitest";

import { assertSupportedEmailGateway } from "./gateway-mode";

describe("email gateway mode", () => {
  it("accepts the mock gateway", () => {
    expect(assertSupportedEmailGateway("mock")).toBe("mock");
  });

  it("rejects the unimplemented resend gateway", () => {
    expect(() => assertSupportedEmailGateway("resend")).toThrow(
      "EMAIL_GATEWAY=resend is not implemented",
    );
  });
});
