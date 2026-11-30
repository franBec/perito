"use server";

import { revalidatePath } from "next/cache";

import { assignEscalation, resolveEscalation } from "@/features/claims";
import { runAction } from "@/lib/action";
import { requireSession } from "@/lib/session";

function revalidateHandover(claimId: string) {
  revalidatePath("/handover");
  revalidatePath(`/claims/${claimId}`);
}

export async function assignEscalationAction(input: {
  claimId: string;
  escalationId: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    assignEscalation({
      claimId: input.claimId,
      escalationId: input.escalationId,
      assignee: session.user.email,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateHandover(input.claimId);
  }

  return result;
}

export async function resolveEscalationAction(input: {
  claimId: string;
  escalationId: string;
  action: string;
  policyId?: string | null;
  note: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    resolveEscalation({
      claimId: input.claimId,
      escalationId: input.escalationId,
      action: input.action,
      policyId: input.policyId ?? null,
      note: input.note,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateHandover(input.claimId);
  }

  return result;
}
