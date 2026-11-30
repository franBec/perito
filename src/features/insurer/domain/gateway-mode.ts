export const INSURER_GATEWAY_MODES = ["mock"] as const;

export type InsurerGatewayMode = (typeof INSURER_GATEWAY_MODES)[number];

/**
 * Only the mock gateway exists in this slice. A real adapter must be added
 * before another mode is allowed, so composition fails fast instead of
 * silently falling back to the mock.
 */
export function assertSupportedInsurerGateway(
  mode: InsurerGatewayMode,
): "mock" {
  if (mode !== "mock") {
    throw new Error(
      "Only INSURER_GATEWAY=mock is implemented. Add a real adapter before changing the mode.",
    );
  }

  return mode;
}
