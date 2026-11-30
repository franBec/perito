"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DemoResetCounts } from "@/features/claims";

import { resetDemoDataAction } from "./actions";

export function DemoResetCard({
  mode,
  evalRunning,
}: {
  mode: "TOKEN" | "OPEN" | "DISABLED";
  evalRunning: boolean;
}) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<DemoResetCounts | null>(null);
  const [error, setError] = useState<string | null>(null);

  const needsToken = mode === "TOKEN";
  const disabled = mode === "DISABLED";
  const canReset =
    !disabled &&
    !evalRunning &&
    confirmed &&
    (!needsToken || token.trim().length > 0);

  async function onReset() {
    if (!confirmed) {
      setError("Confirm that the current demo data should be replaced.");
      return;
    }

    if (!canReset) {
      return;
    }

    setError(null);
    setResult(null);
    setPending(true);

    try {
      const response = await resetDemoDataAction({
        token: needsToken ? token.trim() : "",
      });

      if (!response.ok) {
        setError(response.error.message);
        return;
      }

      setResult(response.data);
      setConfirmed(false);
      setToken("");
      router.refresh();
    } catch {
      setError("Could not reset the demo data.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card data-testid="demo-reset-card">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle>Reset demo data</CardTitle>
        <Badge variant="destructive">Destructive</Badge>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Deletes every non-eval claim with its documents, emails, approvals,
          submissions and uploads. Restores the seeded demo claim and the four
          handover cases. Keeps the demo advisor, the eval history and eval
          claims.
        </p>

        {disabled ? (
          <p
            data-testid="demo-reset-disabled"
            className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground"
          >
            Reset is disabled. Set <code>DEMO_RESET_TOKEN</code> on the server
            to enable it.
          </p>
        ) : null}

        {mode === "OPEN" ? (
          <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            No reset token is configured. This is allowed outside production.
          </p>
        ) : null}

        {evalRunning ? (
          <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            An eval run is in progress. Wait for it to finish before resetting.
          </p>
        ) : null}

        {needsToken ? (
          <div className="space-y-2">
            <Label htmlFor="demo-reset-token">Reset token</Label>
            <Input
              id="demo-reset-token"
              data-testid="demo-reset-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              disabled={pending || disabled}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste the reset token"
            />
          </div>
        ) : null}

        <div className="flex items-start gap-3 rounded-md border border-dashed px-3 py-2">
          <Checkbox
            id="demo-reset-confirm"
            data-testid="demo-reset-confirm"
            checked={confirmed}
            disabled={pending || disabled || evalRunning}
            onCheckedChange={(value) => setConfirmed(value === true)}
          />
          <Label htmlFor="demo-reset-confirm" className="text-xs font-medium">
            I understand the current demo claims will be deleted.
          </Label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            data-testid="demo-reset"
            variant="destructive"
            disabled={pending || !canReset}
            onClick={onReset}
          >
            {pending ? "Resetting…" : "Reset demo data"}
          </Button>
          <span className="text-xs text-muted-foreground">
            One transaction. Safe to run repeatedly.
          </span>
        </div>

        {result !== null ? (
          <p
            data-testid="demo-reset-result"
            className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
          >
            Restored the demo workspace. Deleted {result.claimsDeleted} claims
            and {result.documentsDeleted} documents. Kept{" "}
            {result.evalClaimsKept} eval claims.
          </p>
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
