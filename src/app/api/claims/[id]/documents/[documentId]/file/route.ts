import { runEffect } from "@/effect/runtime";
import { getClaimFormFile } from "@/features/claims";
import { auth } from "@/lib/auth";
import { UnauthenticatedError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

export const runtime = "nodejs";

function contentDisposition(filename: string, attachment: boolean): string {
  const safe = filename.replace(/[^\w.-]+/g, "-");

  return `${attachment ? "attachment" : "inline"}; filename="${safe}"`;
}

export const GET = routeHandler(
  async (
    request,
    context: {
      params: Promise<{ id: string; documentId: string }>;
    },
  ) => {
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session) {
      throw new UnauthenticatedError({ message: "Sign in to continue." });
    }

    const { id, documentId } = await context.params;
    const download =
      new URL(request.url).searchParams.get("download") === "1";
    const file = await runEffect(getClaimFormFile({ claimId: id, documentId }));
    const body = new Blob([new Uint8Array(file.bytes)], { type: file.mime });

    return new Response(body, {
      status: 200,
      headers: {
        "content-type": file.mime,
        "content-length": String(file.bytes.byteLength),
        "content-disposition": contentDisposition(file.filename, download),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);
