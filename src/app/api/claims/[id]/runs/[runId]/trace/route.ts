import { runEffect } from "@/effect/runtime";
import { getClaimRunTraceExport } from "@/features/claims";
import { auth } from "@/lib/auth";
import { NotFoundError, UnauthenticatedError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

export const runtime = "nodejs";

export const GET = routeHandler(
  async (
    request,
    context: {
      params: Promise<{ id: string; runId: string }>;
    },
  ) => {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session) {
      throw new UnauthenticatedError({ message: "Sign in to continue." });
    }

    const { id, runId } = await context.params;
    const trace = await runEffect(
      getClaimRunTraceExport({ claimId: id, runId }),
    );

    if (trace === null) {
      throw new NotFoundError({ resource: "Trace", id: runId });
    }

    return new Response(JSON.stringify(trace, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="perito-trace-${runId}.json"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);
