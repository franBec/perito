import { AutoRefresh } from "@/components/auto-refresh";
import { getLatestEvalRun } from "@/features/evals";
import { EvalDashboard } from "@/features/evals/ui/eval-dashboard";
import { runQuery } from "@/lib/query";

export default async function EvalsPage() {
  const run = await runQuery(getLatestEvalRun());

  return (
    <div className="space-y-6 px-4 lg:px-6">
      <AutoRefresh active={run?.status === "RUNNING"} intervalMs={5000} />
      <div>
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Evals
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Synthetic cases, regression metrics and per-case failure reasons.
        </p>
      </div>
      <EvalDashboard run={run} />
    </div>
  );
}
