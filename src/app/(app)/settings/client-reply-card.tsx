"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

import { simulateClientReplyAction } from "../claims/[id]/actions";

export type ReplyCandidate = {
  id: string;
  label: string;
};

const SKIP_COPY = {
  NOT_AWAITING_REPLY: "That claim is not waiting for a client reply.",
  ALREADY_RECEIVED: "That claim already has the friendly statement.",
} as const;

export function ClientReplyCard({ claims }: { claims: ReplyCandidate[] }) {
  const router = useRouter();
  const [claimId, setClaimId] = useState(claims[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [resultClaimId, setResultClaimId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onReply() {
    if (claimId.length === 0) {
      setError("Choose a claim first.");
      return;
    }

    setError(null);
    setMessage(null);
    setResultClaimId(null);
    setPending(true);

    try {
      const result = await simulateClientReplyAction({ claimId });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      setMessage(
        result.data.status === "ADDED"
          ? "The friendly statement was added. The checklist re-runs."
          : SKIP_COPY[result.data.reason],
      );
      setResultClaimId(claimId);
      router.refresh();
    } catch {
      setError("Could not simulate the client reply.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card data-testid="demo-reply-card">
      <CardHeader>
        <CardTitle>Simulate client reply</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Stores the signed declaração amigável and re-runs the checklist. Only
          claims waiting on the client are eligible.
        </p>

        {claims.length === 0 ? (
          <p className="text-muted-foreground">
            No claim is waiting for a client reply.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="demo-reply-claim">Claim</Label>
              <select
                id="demo-reply-claim"
                data-testid="demo-reply-claim"
                value={claimId}
                disabled={pending}
                onChange={(event) => setClaimId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {claims.map((claim) => (
                  <option key={claim.id} value={claim.id}>
                    {claim.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              type="button"
              data-testid="demo-reply-submit"
              disabled={pending}
              onClick={onReply}
            >
              {pending ? "Adding…" : "Simulate client reply"}
            </Button>
          </>
        )}

        {message !== null ? (
          <p
            data-testid="demo-reply-result"
            className="text-xs text-muted-foreground"
          >
            {message}
          </p>
        ) : null}

        {resultClaimId !== null ? (
          <Link
            href={`/claims/${resultClaimId}`}
            data-testid="demo-reply-open"
            className="text-xs underline underline-offset-2 hover:text-muted-foreground"
          >
            Open the claim
          </Link>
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
