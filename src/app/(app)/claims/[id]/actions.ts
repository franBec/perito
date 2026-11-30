"use server";

import { revalidatePath } from "next/cache";

import {
  approveClientEmail,
  approveSubmission,
  regenerateClaimForm,
  rejectClientEmail,
  rejectSubmission,
  requestSubmissionApproval,
  saveClaimFormInputs,
  simulateClientReply,
} from "@/features/claims";
import { runAction } from "@/lib/action";
import { env } from "@/lib/env";
import { requireSession } from "@/lib/session";

export async function approveClientEmailAction(input: {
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
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function rejectClientEmailAction(input: {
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
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function simulateClientReplyAction(input: {
  claimId: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    simulateClientReply({
      claimId: input.claimId,
      actor: session.user.email,
      now: new Date(),
      limits: {
        maxFileBytes: env.UPLOAD_MAX_FILE_BYTES,
        maxTotalBytes: env.UPLOAD_MAX_TOTAL_BYTES,
      },
    }),
  );

  if (result.ok) {
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function saveClaimFormInputsAction(input: {
  claimId: string;
  values: Record<string, string>;
}) {
  const session = await requireSession();

  const result = await runAction(
    saveClaimFormInputs({
      claimId: input.claimId,
      values: input.values,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function regenerateClaimFormAction(input: {
  claimId: string;
}) {
  await requireSession();

  const result = await runAction(
    regenerateClaimForm({
      claimId: input.claimId,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function requestSubmissionApprovalAction(input: {
  claimId: string;
}) {
  const session = await requireSession();

  const result = await runAction(
    requestSubmissionApproval({
      claimId: input.claimId,
      actor: session.user.email,
      now: new Date(),
    }),
  );

  if (result.ok) {
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function approveSubmissionAction(input: {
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
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}

export async function rejectSubmissionAction(input: {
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
    revalidatePath(`/claims/${input.claimId}`);
  }

  return result;
}
