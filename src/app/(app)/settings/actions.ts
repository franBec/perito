"use server";

import { revalidatePath } from "next/cache";

import { resetDemoData, type DemoResetCounts } from "@/features/claims";
import { runAction, type ActionResult } from "@/lib/action";
import { requireSession } from "@/lib/session";

export async function resetDemoDataAction(): Promise<
  ActionResult<DemoResetCounts>
> {
  const session = await requireSession();

  const result = await runAction(
    resetDemoData({ actor: session.user.email, now: new Date() }),
  );

  if (result.ok) {
    revalidatePath("/settings");
    revalidatePath("/dashboard");
    revalidatePath("/claims");
    revalidatePath("/approvals");
    revalidatePath("/handover");
  }

  return result;
}
