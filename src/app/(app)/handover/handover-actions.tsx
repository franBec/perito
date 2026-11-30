"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { EscalationResolutionAction } from "@/features/claims";

import { assignEscalationAction, resolveEscalationAction } from "./actions";

export type HandoverActionOption = {
  value: EscalationResolutionAction;
  label: string;
};

export type HandoverPolicyChoice = {
  id: string;
  label: string;
};

export function HandoverActions({
  claimId,
  escalationId,
  allowedActions,
  policyOptions,
  assignedTo,
  currentUserEmail,
}: {
  claimId: string;
  escalationId: string;
  allowedActions: HandoverActionOption[];
  policyOptions: HandoverPolicyChoice[];
  assignedTo: string | null;
  currentUserEmail: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<EscalationResolutionAction>(
    allowedActions[0]?.value ?? "CLOSE",
  );
  const [policyId, setPolicyId] = useState<string>(policyOptions[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"assign" | "resolve" | null>(null);

  const needsPolicy = action === "ASSIGN_POLICY";
  const overrides = action === "OVERRIDE_COVERAGE";
  const assignedToMe = assignedTo === currentUserEmail;

  async function onAssign() {
    setError(null);
    setPending("assign");

    try {
      const result = await assignEscalationAction({ claimId, escalationId });

      if (!result.ok) {
        setError(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setError("Could not assign this handover.");
    } finally {
      setPending(null);
    }
  }

  async function onResolve() {
    setError(null);
    setPending("resolve");

    try {
      const result = await resolveEscalationAction({
        claimId,
        escalationId,
        action,
        policyId: needsPolicy ? policyId : null,
        note,
      });

      if (!result.ok) {
        setError(
          result.error.fields?.note?.[0] ??
            result.error.fields?.policyId?.[0] ??
            result.error.fields?.action?.[0] ??
            result.error.message,
        );
        return;
      }

      setOpen(false);
      setNote("");
      router.refresh();
    } catch {
      setError("Could not record this decision.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-3" data-testid="handover-actions">
      <div className="flex flex-wrap items-center gap-2">
        {assignedTo === null ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="handover-assign"
            disabled={pending !== null}
            onClick={onAssign}
          >
            Assign to me
          </Button>
        ) : (
          <Badge variant="outline" data-testid="handover-assignee">
            {assignedToMe ? "Assigned to you" : `Assigned to ${assignedTo}`}
          </Badge>
        )}
        <Button
          type="button"
          size="sm"
          data-testid="handover-resolve"
          onClick={() => {
            setOpen((value) => !value);
            setError(null);
          }}
        >
          {open ? "Cancel" : "Resolve"}
        </Button>
      </div>

      {open ? (
        <div className="space-y-3 rounded-md border p-3">
          <div className="space-y-1">
            <Label htmlFor={`handover-action-${escalationId}`}>Decision</Label>
            <select
              id={`handover-action-${escalationId}`}
              data-testid="handover-action"
              value={action}
              onChange={(event) =>
                setAction(event.target.value as EscalationResolutionAction)
              }
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
            >
              {allowedActions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {needsPolicy ? (
            <div className="space-y-1">
              <Label htmlFor={`handover-policy-${escalationId}`}>Policy</Label>
              <select
                id={`handover-policy-${escalationId}`}
                data-testid="handover-policy"
                value={policyId}
                onChange={(event) => setPolicyId(event.target.value)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
              >
                {policyOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {overrides ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
              Perito will not confirm coverage. You are recording your own
              decision and the case moves on. The note is part of the audit
              record.
            </p>
          ) : null}

          <div className="space-y-1">
            <Label htmlFor={`handover-note-${escalationId}`}>Note</Label>
            <Textarea
              id={`handover-note-${escalationId}`}
              data-testid="handover-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What did you check, and why is this the right decision?"
              rows={3}
            />
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="handover-submit"
            disabled={pending !== null}
            onClick={onResolve}
          >
            {pending === "resolve" ? "Saving…" : "Record decision"}
          </Button>
        </div>
      ) : null}

      {error !== null ? (
        <p className="text-sm text-destructive" data-testid="handover-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
