import { z } from "zod";

import { runEffect } from "@/effect/runtime";
import { resetDemoData } from "@/features/claims";
import { verifyDemoResetToken } from "@/lib/demo-token";
import { env } from "@/lib/env";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  confirm: z.literal("RESET"),
});

function readToken(request: Request): string | null {
  const authorization = request.headers.get("authorization");

  if (
    authorization !== null &&
    authorization.toLowerCase().startsWith("bearer ")
  ) {
    return authorization.slice("bearer ".length).trim();
  }

  return request.headers.get("x-demo-reset-token");
}

export const POST = routeHandler(async (request) => {
  // The machine endpoint is token-only in every environment. The settings
  // action uses the same token, but with an open development fallback.
  const expected = env.DEMO_RESET_TOKEN;

  if (expected === undefined) {
    throw new NotFoundError({ resource: "Demo reset" });
  }

  if (!verifyDemoResetToken(readToken(request), expected)) {
    throw new ForbiddenError({
      message: "Invalid demo reset token.",
      reason: "INVALID_DEMO_RESET_TOKEN",
    });
  }

  const body = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);

  if (!parsed.success) {
    throw new ValidationError({
      message: 'Send `{ "confirm": "RESET" }`.',
      fields: { confirm: ['Send the literal "RESET".'] },
    });
  }

  const counts = await runEffect(
    resetDemoData({ actor: "demo-api", now: new Date() }),
  );

  return Response.json(
    { ok: true, counts },
    { headers: { "cache-control": "no-store" } },
  );
});
