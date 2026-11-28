import { problemResponse, statusFor, toAppErrorShape } from "./error-shape";
import { isNextControlFlow } from "./framework-errors";
import { logger } from "./logger";

type RouteHandler<Context> = (
  request: Request,
  context: Context,
) => Promise<Response>;

export function routeHandler<Context>(
  handler: RouteHandler<Context>,
): RouteHandler<Context> {
  return async (request, context) => {
    const traceId =
      request.headers.get("x-request-id") ?? crypto.randomUUID();

    try {
      const response = await handler(request, context);
      response.headers.set("x-trace-id", traceId);

      return response;
    } catch (cause) {
      if (isNextControlFlow(cause)) {
        throw cause;
      }

      const error = toAppErrorShape(cause, traceId);
      const isServerError = statusFor(error.code) >= 500;
      const log = isServerError ? logger.error : logger.warn;
      log("Route handler failed", {
        traceId,
        code: error.code,
        method: request.method,
        path: new URL(request.url).pathname,
        ...(isServerError ? { cause } : {}),
      });

      return problemResponse(error, new URL(request.url).pathname);
    }
  };
}
