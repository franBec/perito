"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  approvalStatusLabel,
  outboxStatusLabel,
  type ClaimEmailView,
  type ClaimState,
} from "@/features/claims";

import {
  approveClientEmailAction,
  rejectClientEmailAction,
  simulateClientReplyAction,
} from "./actions";

const decidedAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

function statusVariant(
  status: ClaimEmailView["status"],
): "secondary" | "destructive" | "outline" {
  if (status === "APPROVED") {
    return "secondary";
  }

  if (status === "REJECTED") {
    return "destructive";
  }

  return "outline";
}

function skippedMessage(reason: ClaimEmailView["skippedReason"]): string {
  if (reason === "NO_MISSING_ITEMS") {
    return "The draft was skipped because no required documents are missing.";
  }

  if (reason === "NO_RECIPIENT") {
    return "The draft was skipped because the claim has no client email.";
  }

  return "No client email yet. The draft is created when the checklist finds missing documents.";
}

export function ClientEmailCard({
  claimId,
  state,
  email,
  friendlyStatementPresent,
}: {
  claimId: string;
  state: ClaimState;
  email: ClaimEmailView;
  friendlyStatementPresent: boolean;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState(email.subject ?? "");
  const [body, setBody] = useState(email.body ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"approve" | "reject" | "reply" | null>(
    null,
  );

  const busy = pending !== null;
  const canDecide =
    email.status === "PENDING" &&
    email.approvalId !== null &&
    state === "DOCS_PENDING";
  const canReply =
    email.status === "APPROVED" &&
    email.outbox?.status === "SENT" &&
    state === "DOCS_PENDING" &&
    !friendlyStatementPresent;

  async function onApprove() {
    if (email.approvalId === null) {
      return;
    }

    setError(null);
    setPending("approve");

    try {
      const result = await approveClientEmailAction({
        claimId,
        approvalId: email.approvalId,
        subject,
        body,
      });

      if (!result.ok) {
        setError(
          result.error.fields?.subject?.[0] ??
            result.error.fields?.body?.[0] ??
            result.error.message,
        );
        return;
      }

      router.refresh();
    } catch {
      setError("Could not send the client email.");
    } finally {
      setPending(null);
    }
  }

  async function onReject() {
    if (email.approvalId === null) {
      return;
    }

    if (reason.trim().length === 0) {
      setError("Enter a reason for the rejection.");
      return;
    }

    setError(null);
    setPending("reject");

    try {
      const result = await rejectClientEmailAction({
        claimId,
        approvalId: email.approvalId,
        reason,
      });

      if (!result.ok) {
        setError(result.error.fields?.reason?.[0] ?? result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not reject the client email.");
    } finally {
      setPending(null);
    }
  }

  async function onSimulateReply() {
    setError(null);
    setPending("reply");

    try {
      const result = await simulateClientReplyAction({ claimId });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not add the client reply.");
    } finally {
      setPending(null);
    }
  }

  return (
    <Card
      id="client-email"
      data-testid="client-email-card"
      className="scroll-mt-24"
    >
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Client email</CardTitle>
        {email.status !== "NONE" ? (
          <Badge
            data-testid="client-email-status"
            variant={statusVariant(email.status)}
          >
            {email.status === "PENDING"
              ? approvalStatusLabel("PENDING")
              : email.status === "APPROVED"
                ? "Sent"
                : approvalStatusLabel("REJECTED")}
          </Badge>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {email.status === "NONE" ? (
          <p className="text-sm text-muted-foreground">
            {state === "DOCS_PENDING"
              ? "Drafting the client email…"
              : skippedMessage(email.skippedReason)}
          </p>
        ) : null}

        {email.status === "PENDING" && email.approvalId !== null ? (
          <>
            <p
              className="text-sm text-muted-foreground"
              data-testid="client-email-to"
            >
              To: {email.to ?? "unknown recipient"}
            </p>

            <div className="space-y-2">
              <Label htmlFor="client-email-subject">Subject</Label>
              <Input
                id="client-email-subject"
                data-testid="client-email-subject"
                value={subject}
                disabled={busy || !canDecide}
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="client-email-body">Body</Label>
              <Textarea
                id="client-email-body"
                data-testid="client-email-body"
                value={body}
                rows={12}
                disabled={busy || !canDecide}
                onChange={(event) => setBody(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="client-email-reason">
                Rejection reason (required to reject)
              </Label>
              <Textarea
                id="client-email-reason"
                data-testid="client-email-reason"
                value={reason}
                rows={2}
                disabled={busy || !canDecide}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Why should this email not be sent?"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                data-testid="client-email-approve"
                disabled={busy || !canDecide}
                onClick={onApprove}
              >
                {pending === "approve" ? "Sending…" : "Approve and send"}
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="client-email-reject"
                disabled={busy || !canDecide}
                onClick={onReject}
              >
                {pending === "reject" ? "Rejecting…" : "Reject"}
              </Button>
            </div>
          </>
        ) : null}

        {email.status === "APPROVED" ? (
          <>
            <div className="space-y-1 text-sm">
              <p className="font-medium">{email.subject}</p>
              <p
                className="text-muted-foreground"
                data-testid="client-email-to"
              >
                To: {email.to ?? "unknown recipient"}
              </p>
            </div>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 text-sm">
              {email.body}
            </pre>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge
                data-testid="client-email-outbox-status"
                variant={
                  email.outbox?.status === "SENT" ? "secondary" : "outline"
                }
              >
                {email.outbox === null
                  ? "No outbox row"
                  : outboxStatusLabel(email.outbox.status)}
              </Badge>
              <span>
                Mock outbox
                {email.outbox?.sentAt != null
                  ? ` · ${decidedAtFormat.format(email.outbox.sentAt)}`
                  : ""}
              </span>
            </div>
            {email.decidedBy !== null ? (
              <p
                className="text-xs text-muted-foreground"
                data-testid="client-email-decided-by"
              >
                Approved by {email.decidedBy}
                {email.decidedAt !== null
                  ? ` · ${decidedAtFormat.format(email.decidedAt)}`
                  : ""}
              </p>
            ) : null}
            {friendlyStatementPresent ? (
              <p className="text-xs text-muted-foreground">
                Client reply received. The checklist was re-checked.
              </p>
            ) : null}
            {canReply ? (
              <Button
                type="button"
                variant="outline"
                data-testid="simulate-client-reply"
                disabled={busy}
                onClick={onSimulateReply}
              >
                {pending === "reply"
                  ? "Adding the reply…"
                  : "Simulate client reply"}
              </Button>
            ) : null}
          </>
        ) : null}

        {email.status === "REJECTED" ? (
          <>
            <p className="text-sm text-muted-foreground">
              No email was sent. The claim needs human review.
            </p>
            <div className="space-y-1 text-sm">
              <p className="font-medium">{email.subject}</p>
              <p className="whitespace-pre-wrap text-muted-foreground">
                {email.reason ?? "No reason recorded."}
              </p>
            </div>
            {email.decidedBy !== null ? (
              <p
                className="text-xs text-muted-foreground"
                data-testid="client-email-decided-by"
              >
                Rejected by {email.decidedBy}
                {email.decidedAt !== null
                  ? ` · ${decidedAtFormat.format(email.decidedAt)}`
                  : ""}
              </p>
            ) : null}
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
