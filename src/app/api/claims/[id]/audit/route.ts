import { runEffect } from "@/effect/runtime";
import { getClaimAudit } from "@/features/claims";
import { auth } from "@/lib/auth";
import { NotFoundError, UnauthenticatedError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

export const runtime = "nodejs";

export const GET = routeHandler(
  async (
    request,
    context: {
      params: Promise<{ id: string }>;
    },
  ) => {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session) {
      throw new UnauthenticatedError({ message: "Sign in to continue." });
    }

    const { id } = await context.params;
    const audit = await runEffect(getClaimAudit(id));

    if (audit === null) {
      throw new NotFoundError({ resource: "Claim", id });
    }

    return Response.json(audit, {
      status: 200,
      headers: {
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);
