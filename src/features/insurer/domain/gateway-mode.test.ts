import { describe, expect, it } from "vitest";

import {
  INSURER_GATEWAY_MODES,
  assertSupportedInsurerGateway,
  type InsurerGatewayMode,
} from "./gateway-mode";

describe("insurer gateway mode", () => {
  it("supports the mock gateway", () => {
    expect(INSURER_GATEWAY_MODES).toEqual(["mock"]);
    expect(assertSupportedInsurerGateway("mock")).toBe("mock");
  });

  it("fails fast for an unimplemented gateway", () => {
    expect(() =>
      assertSupportedInsurerGateway("atlantica" as InsurerGatewayMode),
    ).toThrow(/Only INSURER_GATEWAY=mock/);
  });
});
