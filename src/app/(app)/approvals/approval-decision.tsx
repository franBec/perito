"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ApprovalQueueItemView } from "@/features/claims";

import {
  approveEmailFromQueueAction,
  approveSubmissionFromQueueAction,
  rejectEmailFromQueueAction,
  rejectSubmissionFromQueueAction,
} from "./actions";

export function ApprovalDecision({ item }: { item: ApprovalQueueItemView }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [simulateOutage, setSimulateOutage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"approve" | "reject" | null>(null);

  async function onApprove() {
    setError(null);
    setPending("approve");

    try {
      const result =
        item.type === "EMAIL_SEND" && item.email !== null
          ? await approveEmailFromQueueAction({
              claimId: item.claimId,
              approvalId: item.approvalId,
              subject: item.email.subject,
              body: item.email.body,
            })
          : await approveSubmissionFromQueueAction({
              claimId: item.claimId,
              approvalId: item.approvalId,
              simulateOutage,
            });

      if (!result.ok) {
        setError(result.error.message);
        router.refresh();
        return;
      }

      router.refresh();
    } catch {
      setError("Could not record the decision.");
    } finally {
      setPending(null);
    }
  }

  async function onReject() {
    setError(null);
    setPending("reject");

    try {
      const result =
        item.type === "EMAIL_SEND"
          ? await rejectEmailFromQueueAction({
              claimId: item.claimId,
              approvalId: item.approvalId,
              reason,
            })
          : await rejectSubmissionFromQueueAction({
              claimId: item.claimId,
              approvalId: item.approvalId,
              reason,
            });

      if (!result.ok) {
        setError(result.error.fields?.reason?.[0] ?? result.error.message);
        return;
      }

      setShowReject(false);
      setReason("");
      router.refresh();
    } catch {
      setError("Could not record the rejection.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          data-testid="approval-approve"
          disabled={pending !== null || item.stale}
          onClick={onApprove}
        >
          {pending === "approve" ? "Saving…" : "Approve as drafted"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="approval-reject"
          disabled={pending !== null}
          onClick={() => {
            setShowReject((value) => !value);
            setError(null);
          }}
        >
          Reject
        </Button>
        {item.type === "CLAIM_SUBMIT" ? (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              data-testid="approval-outage"
              checked={simulateOutage}
              onChange={(event) => setSimulateOutage(event.target.checked)}
            />
            Simulate insurer outage
          </label>
        ) : null}
      </div>

      {showReject ? (
        <div className="space-y-2 rounded-md border p-3">
          <Label htmlFor={`approval-reason-${item.approvalId}`}>Reason</Label>
          <Textarea
            id={`approval-reason-${item.approvalId}`}
            data-testid="approval-reason"
            rows={2}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Why is this being rejected?"
          />
          <Button
            type="button"
            size="sm"
            variant="destructive"
            data-testid="approval-reject-submit"
            disabled={pending !== null}
            onClick={onReject}
          >
            {pending === "reject" ? "Saving…" : "Confirm rejection"}
          </Button>
        </div>
      ) : null}

      {error !== null ? (
        <p className="text-sm text-destructive" data-testid="approval-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
