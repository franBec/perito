export const EMAIL_GATEWAY_MODES = ["mock", "resend"] as const;

export type EmailGatewayMode = (typeof EMAIL_GATEWAY_MODES)[number];

/**
 * Only the mock gateway exists in this slice. A real adapter must be added
 * before `EMAIL_GATEWAY=resend` is allowed, so composition fails fast instead
 * of silently falling back to the mock.
 */
export function assertSupportedEmailGateway(
  mode: EmailGatewayMode,
): "mock" {
  if (mode !== "mock") {
    throw new Error(
      "EMAIL_GATEWAY=resend is not implemented. Use EMAIL_GATEWAY=mock.",
    );
  }

  return mode;
}
