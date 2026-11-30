export type {
  EmailGatewayShape,
  EmailSendReceipt,
  OutboundEmail,
} from "./application/ports/email-gateway";
export { EmailGateway } from "./application/ports/email-gateway";
export {
  EMAIL_GATEWAY_MODES,
  assertSupportedEmailGateway,
  type EmailGatewayMode,
} from "./domain/gateway-mode";
