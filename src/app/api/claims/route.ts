import { z } from "zod";

import { runEffect } from "@/effect/runtime";
import { MAX_PACKET_FILES, createClaimFromPacket } from "@/features/claims";
import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { UnauthenticatedError, ValidationError } from "@/lib/errors";
import { routeHandler } from "@/lib/route";

export const runtime = "nodejs";

const intakeSchema = z.object({
  emailSubject: z
    .string()
    .trim()
    .min(1, "Enter the email subject.")
    .max(200, "The email subject must be 200 characters or fewer."),
  emailBody: z
    .string()
    .max(10_000, "The email body must be 10,000 characters or fewer.")
    .optional(),
  policyNumber: z
    .string()
    .trim()
    .max(40, "The policy number must be 40 characters or fewer.")
    .optional(),
});

function formValue(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);

  return typeof value === "string" ? value : undefined;
}

function fieldsFromIssues(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>,
): Record<string, string[]> {
  const fields: Record<string, string[]> = {};

  for (const issue of issues) {
    const key = issue.path[0];

    if (typeof key === "string") {
      fields[key] = [...(fields[key] ?? []), issue.message];
    }
  }

  return fields;
}

export const POST = routeHandler(async (request) => {
  const session = await auth.api.getSession({ headers: request.headers });

  if (!session) {
    throw new UnauthenticatedError({ message: "Sign in to continue." });
  }

  const contentLength = Number(request.headers.get("content-length"));
  const envelopeLimit = env.UPLOAD_MAX_TOTAL_BYTES + 1024 * 1024;

  if (Number.isFinite(contentLength) && contentLength > envelopeLimit) {
    throw new ValidationError({
      message: "The packet is too large.",
      fields: { files: ["The packet is too large."] },
    });
  }

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    throw new ValidationError({
      message: "Could not read the packet.",
      fields: { files: ["Could not read the packet."] },
    });
  }

  const parsed = intakeSchema.safeParse({
    emailSubject: formValue(formData, "emailSubject"),
    emailBody: formValue(formData, "emailBody"),
    policyNumber: formValue(formData, "policyNumber"),
  });

  if (!parsed.success) {
    throw new ValidationError({
      message: "Check the claim packet details.",
      fields: fieldsFromIssues(parsed.error.issues),
    });
  }

  const entries = formData
    .getAll("files")
    .filter(
      (entry): entry is File =>
        typeof entry !== "string" && entry.name.length > 0,
    );

  if (entries.length === 0) {
    throw new ValidationError({
      message: "Add at least one file.",
      fields: { files: ["Add at least one file."] },
    });
  }

  if (entries.length > MAX_PACKET_FILES) {
    throw new ValidationError({
      message: `Attach at most ${MAX_PACKET_FILES} files.`,
      fields: { files: [`Attach at most ${MAX_PACKET_FILES} files.`] },
    });
  }

  let files: Array<{
    filename: string;
    data: Uint8Array;
    kind: "OTHER";
  }>;

  try {
    files = await Promise.all(
      entries.map(async (entry) => ({
        filename: entry.name,
        data: new Uint8Array(await entry.arrayBuffer()),
        kind: "OTHER" as const,
      })),
    );
  } catch {
    throw new ValidationError({
      message: "Could not read the packet.",
      fields: { files: ["Could not read the packet."] },
    });
  }

  const result = await runEffect(
    createClaimFromPacket({
      emailSubject: parsed.data.emailSubject,
      emailBody: parsed.data.emailBody,
      policyNumber: parsed.data.policyNumber,
      files,
      limits: {
        maxFileBytes: env.UPLOAD_MAX_FILE_BYTES,
        maxTotalBytes: env.UPLOAD_MAX_TOTAL_BYTES,
      },
      actor: session.user.email,
      now: new Date(),
    }),
  );

  return Response.json(
    { id: result.id },
    {
      status: 201,
      headers: { Location: `/claims/${result.id}` },
    },
  );
});
