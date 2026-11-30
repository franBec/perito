"use server";

import { revalidatePath } from "next/cache";

import {
  approveClientEmail,
  approveSubmission,
  rejectClientEmail,
  rejectSubmission,
} from "@/features/claims";
import { runAction } from "@/lib/action";
import { requireSession } from "@/lib/session";

function revalidateApproval(claimId: string) {
  revalidatePath("/approvals");
  revalidatePath("/handover");
  revalidatePath(`/claims/${claimId}`);
}

export async function approveEmailFromQueueAction(input: {
  claimId: string;
  approvalId: string;
  subject: string;
  body: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    approveClientEmail({
      claimId: input.claimId,
      approvalId: input.approvalId,
      subject: input.subject,
      body: input.body,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateApproval(input.claimId);
  }

  return result;
}

export async function rejectEmailFromQueueAction(input: {
  claimId: string;
  approvalId: string;
  reason: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    rejectClientEmail({
      claimId: input.claimId,
      approvalId: input.approvalId,
      reason: input.reason,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateApproval(input.claimId);
  }

  return result;
}

export async function approveSubmissionFromQueueAction(input: {
  claimId: string;
  approvalId: string;
  simulateOutage: boolean;
}) {
  const session = await requireSession();

  const result = await runAction(
    approveSubmission({
      claimId: input.claimId,
      approvalId: input.approvalId,
      simulateOutage: input.simulateOutage,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateApproval(input.claimId);
  }

  return result;
}

export async function rejectSubmissionFromQueueAction(input: {
  claimId: string;
  approvalId: string;
  reason: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    rejectSubmission({
      claimId: input.claimId,
      approvalId: input.approvalId,
      reason: input.reason,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidateApproval(input.claimId);
  }

  return result;
}
