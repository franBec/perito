"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  claimSubmissionStatusLabel,
  type ClaimState,
  type ClaimSubmissionView,
} from "@/features/claims";

import {
  approveSubmissionAction,
  rejectSubmissionAction,
  requestSubmissionApprovalAction,
} from "./actions";

const submittedAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function statusVariant(
  status: ClaimSubmissionView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "SUBMITTED") {
    return "secondary";
  }

  if (status === "FAILED" || status === "REJECTED") {
    return "destructive";
  }

  return "outline";
}

function emptyMessage(state: ClaimState): string {
  if (state === "NEEDS_HUMAN") {
    return "The claim needs human review before a submission can be prepared.";
  }

  return "The submission gate opens when the claim form is complete.";
}

function gatewayLabel(gateway: string | null): string {
  if (gateway === "mock") {
    return "Mock";
  }

  return gateway ?? "Unknown";
}

export function ClaimSubmissionCard({
  claimId,
  state,
  submission,
  initialSimulateOutage = false,
}: {
  claimId: string;
  state: ClaimState;
  submission: ClaimSubmissionView;
  initialSimulateOutage?: boolean;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [simulateOutage, setSimulateOutage] = useState(initialSimulateOutage);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<
    "request" | "approve" | "reject" | null
  >(null);

  const busy = pending !== null;
  const canDecide =
    submission.status === "AWAITING_APPROVAL" && submission.approvalId !== null;

  async function onRequest() {
    setError(null);
    setPending("request");

    try {
      const result = await requestSubmissionApprovalAction({ claimId });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not request submission approval.");
    } finally {
      setPending(null);
    }
  }

  async function onApprove() {
    if (submission.approvalId === null) {
      return;
    }

    setError(null);
    setPending("approve");

    try {
      const result = await approveSubmissionAction({
        claimId,
        approvalId: submission.approvalId,
        simulateOutage,
      });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not approve the submission.");
    } finally {
      setPending(null);
    }
  }

  async function onReject() {
    if (submission.approvalId === null) {
      return;
    }

    if (reason.trim().length === 0) {
      setError("Enter a reason for the rejection.");
      return;
    }

    setError(null);
    setPending("reject");

    try {
      const result = await rejectSubmissionAction({
        claimId,
        approvalId: submission.approvalId,
        reason,
      });

      if (!result.ok) {
        setError(result.error.fields?.reason?.[0] ?? result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not reject the submission.");
    } finally {
      setPending(null);
    }
  }

  return (
    <Card
      id="claim-submission"
      data-testid="claim-submission-card"
      className="scroll-mt-24"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Submission</CardTitle>
        <Badge
          data-testid="claim-submission-status"
          variant={statusVariant(submission.status)}
        >
          {claimSubmissionStatusLabel(submission.status)}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          The claim leaves the desk only after a human approval. This demo uses
          the mock Atlântica insurer gateway.
        </p>

        {submission.status === "NONE" ? (
          <p className="text-muted-foreground">{emptyMessage(state)}</p>
        ) : null}

        {submission.status === "READY" ? (
          <>
            <div className="space-y-1">
              <p className="font-medium">The claim form is complete.</p>
              <p className="text-muted-foreground">
                Requesting approval freezes the generated PDF and opens the
                submission gate.
              </p>
              {submission.formFilename !== null ? (
                <p className="text-xs text-muted-foreground">
                  {submission.formFilename}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              data-testid="claim-submission-request"
              disabled={busy}
              onClick={onRequest}
            >
              {pending === "request"
                ? "Requesting…"
                : "Request submission approval"}
            </Button>
          </>
        ) : null}

        {submission.status === "AWAITING_APPROVAL" &&
        submission.approvalId !== null ? (
          <>
            <p className="text-muted-foreground">
              Approval is required before anything is sent. Approving enqueues
              the worker submission with a durable idempotency key.
            </p>

            {submission.formFilename !== null ? (
              <p className="text-xs text-muted-foreground">
                {submission.formFilename}
              </p>
            ) : null}

            <div className="flex items-start gap-3 rounded-md border border-dashed px-3 py-2">
              <Checkbox
                id="claim-submission-outage"
                data-testid="claim-submission-outage"
                checked={simulateOutage}
                disabled={busy}
                onCheckedChange={(value) => setSimulateOutage(value === true)}
              />
              <div className="space-y-1">
                <Label
                  htmlFor="claim-submission-outage"
                  className="text-xs font-medium"
                >
                  Simulate insurer outage (demo)
                </Label>
                <p className="text-xs text-muted-foreground">
                  The mock gateway returns 503 on the first attempt. The worker
                  retries with the same idempotency key.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="claim-submission-reason">
                Rejection reason (required to reject)
              </Label>
              <Textarea
                id="claim-submission-reason"
                data-testid="claim-submission-reason"
                value={reason}
                rows={2}
                disabled={busy || !canDecide}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why should this claim not be submitted?"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                data-testid="claim-submission-approve"
                disabled={busy || !canDecide}
                onClick={onApprove}
              >
                {pending === "approve" ? "Submitting…" : "Approve and submit"}
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="claim-submission-reject"
                disabled={busy || !canDecide}
                onClick={onReject}
              >
                {pending === "reject" ? "Rejecting…" : "Reject"}
              </Button>
            </div>
          </>
        ) : null}

        {submission.status === "SUBMITTING" ? (
          <>
            <p className="text-muted-foreground">
              The worker is submitting the claim. Transient failures retry with
              the same idempotency key.
            </p>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <Badge variant="outline" data-testid="claim-submission-attempts">
                {submission.attempts === 1
                  ? "1 attempt"
                  : `${submission.attempts} attempts`}
              </Badge>
              {submission.maxAttempts !== null ? (
                <span>of {submission.maxAttempts}</span>
              ) : null}
            </div>
            {submission.lastError !== null ? (
              <p
                className="text-xs text-destructive"
                data-testid="claim-submission-error"
              >
                Last error: {submission.lastError}
              </p>
            ) : null}
          </>
        ) : null}

        {submission.status === "SUBMITTED" ? (
          <>
            <div className="space-y-1">
              <p className="font-medium">The claim was submitted.</p>
              <p className="text-muted-foreground">
                One receipt exists. A duplicate job does not submit again.
              </p>
            </div>

            <div className="grid gap-2 rounded-md border bg-muted/20 p-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Gateway</p>
                <p data-testid="claim-submission-gateway">
                  {gatewayLabel(submission.gateway)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Reference</p>
                <p
                  data-testid="claim-submission-reference"
                  className="font-mono"
                >
                  {submission.reference ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Submitted at</p>
                <p data-testid="claim-submission-submitted-at">
                  {submission.submittedAt !== null
                    ? submittedAtFormat.format(submission.submittedAt)
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Attempts</p>
                <p data-testid="claim-submission-attempts">
                  {submission.attempts === 1
                    ? "1 attempt"
                    : `${submission.attempts} attempts`}
                  {submission.attempts > 1
                    ? ` · ${submission.attempts - 1} retries`
                    : ""}
                </p>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              Simulated outage: {submission.simulateOutage ? "yes" : "no"}
            </p>
            {submission.decidedBy !== null ? (
              <p
                className="text-xs text-muted-foreground"
                data-testid="claim-submission-decided-by"
              >
                Approved by {submission.decidedBy}
                {submission.decidedAt !== null
                  ? ` · ${submittedAtFormat.format(submission.decidedAt)}`
                  : ""}
              </p>
            ) : null}
          </>
        ) : null}

        {submission.status === "REJECTED" ? (
          <>
            <p className="text-muted-foreground">
              No submission was sent. The claim needs human review.
            </p>
            <p className="whitespace-pre-wrap">
              {submission.reason ?? "No reason recorded."}
            </p>
            {submission.decidedBy !== null ? (
              <p
                className="text-xs text-muted-foreground"
                data-testid="claim-submission-decided-by"
              >
                Rejected by {submission.decidedBy}
                {submission.decidedAt !== null
                  ? ` · ${submittedAtFormat.format(submission.decidedAt)}`
                  : ""}
              </p>
            ) : null}
          </>
        ) : null}

        {submission.status === "FAILED" ? (
          <>
            <p className="text-destructive">
              The submission failed and the claim needs human review.
            </p>
            {submission.lastError !== null ? (
              <p className="text-sm" data-testid="claim-submission-error">
                {submission.lastError}
              </p>
            ) : null}
            <p
              className="text-xs text-muted-foreground"
              data-testid="claim-submission-attempts"
            >
              {submission.attempts === 1
                ? "1 attempt"
                : `${submission.attempts} attempts`}
            </p>
          </>
        ) : null}

        {error !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
