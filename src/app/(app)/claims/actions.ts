"use server";

import { createDemoClaim } from "@/features/claims";
import { runAction, type ActionResult } from "@/lib/action";
import { env } from "@/lib/env";
import { requireSession } from "@/lib/session";

export async function loadDemoPacketAction(): Promise<
  ActionResult<{ id: string }>
> {
  const session = await requireSession();

  return runAction(
    createDemoClaim(session.user.email, new Date(), {
      maxFileBytes: env.UPLOAD_MAX_FILE_BYTES,
      maxTotalBytes: env.UPLOAD_MAX_TOTAL_BYTES,
    }),
  );
}
