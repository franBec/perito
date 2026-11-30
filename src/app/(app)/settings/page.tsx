import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { listClaims, listPendingApprovals } from "@/features/claims";
import { getLatestEvalRun } from "@/features/evals";
import { demoResetMode } from "@/lib/demo-token";
import { env } from "@/lib/env";
import { runQuery } from "@/lib/query";
import { requireSession } from "@/lib/session";

import { ClientReplyCard } from "./client-reply-card";
import { DemoPacketCard } from "./demo-packet-card";
import { DemoResetCard } from "./demo-reset-card";
import { InsurerOutageCard } from "./insurer-outage-card";

const createdAtFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function RuntimeRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono text-xs">{value}</span>
    </div>
  );
}

export default async function SettingsPage() {
  await requireSession();

  const [claims, approvals, evalRun] = await Promise.all([
    runQuery(listClaims()),
    runQuery(listPendingApprovals()),
    runQuery(getLatestEvalRun()),
  ]);

  const replyCandidates = claims
    .filter((claim) => claim.state === "DOCS_PENDING")
    .map((claim) => ({
      id: claim.id,
      label: `${claim.summary ?? "Untitled claim"} · ${createdAtFormat.format(claim.createdAt)}`,
    }));

  const outageCandidates = approvals.pending
    .filter((approval) => approval.type === "CLAIM_SUBMIT")
    .map((approval) => ({
      claimId: approval.claimId,
      label: approval.claimSummary ?? "Untitled claim",
      ageMinutes: approval.ageMinutes,
    }));

  const resetMode = demoResetMode({
    token: env.DEMO_RESET_TOKEN,
    nodeEnv: env.NODE_ENV,
  });

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div>
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Demo controls
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Reset the workspace, load the demo packet, resume a client reply and
          reach the submission outage. Every action is synthetic and local.
        </p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <DemoResetCard
          mode={resetMode}
          evalRunning={evalRun?.status === "RUNNING"}
        />
        <DemoPacketCard />
        <ClientReplyCard claims={replyCandidates} />
        <InsurerOutageCard approvals={outageCandidates} />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card data-testid="demo-evals-card">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <CardTitle>Evals</CardTitle>
            {evalRun !== null ? (
              <Badge variant="outline">{evalRun.modeLabel}</Badge>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {evalRun === null ? (
              <p className="text-muted-foreground">No eval run yet.</p>
            ) : (
              <>
                <p>
                  {evalRun.statusLabel} · {evalRun.passedCount}/
                  {evalRun.caseCount} passed
                </p>
                <p className="text-xs text-muted-foreground">
                  Started {createdAtFormat.format(evalRun.startedAt)}
                </p>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Evals run from the CLI so the runner keeps exclusive access to the
              job queue.
            </p>
            <pre className="overflow-x-auto rounded-md border bg-muted/30 px-3 py-2 text-xs">
              <code>{`pnpm eval:mock   # fixture, CI\npnpm eval         # live OpenRouter, manual`}</code>
            </pre>
            <Link
              href="/evals"
              className="text-xs underline underline-offset-2 hover:text-muted-foreground"
            >
              Open the eval dashboard
            </Link>
          </CardContent>
        </Card>

        <Card data-testid="demo-runtime-card">
          <CardHeader>
            <CardTitle>Runtime</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <RuntimeRow label="LLM mode" value={env.LLM_MODE} />
            <RuntimeRow label="Email gateway" value={env.EMAIL_GATEWAY} />
            <RuntimeRow label="Insurer gateway" value={env.INSURER_GATEWAY} />
            <RuntimeRow
              label="Reset token"
              value={
                resetMode === "TOKEN"
                  ? "required"
                  : resetMode === "DISABLED"
                    ? "disabled"
                    : "open (dev)"
              }
            />
            <RuntimeRow
              label="Reset API"
              value={env.DEMO_RESET_TOKEN ? "token required" : "disabled"}
            />
            <p className="pt-2 text-xs text-muted-foreground">
              The worker is local only until Slice 16. In production, claims
              stay at their pre-worker state.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
