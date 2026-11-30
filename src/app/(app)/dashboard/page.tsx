import {
  CheckCircle2Icon,
  FileTextIcon,
  InboxIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const metrics = [
  {
    label: "Open claims",
    value: "0",
    hint: "No packets ingested yet",
    icon: FileTextIcon,
  },
  {
    label: "Awaiting approval",
    value: "0",
    hint: "Human gates stay empty",
    icon: CheckCircle2Icon,
  },
  {
    label: "Missing documents",
    value: "0",
    hint: "No client emails drafted",
    icon: InboxIcon,
  },
  {
    label: "Escalations",
    value: "0",
    hint: "No handovers yet",
    icon: ShieldAlertIcon,
  },
];

export default function DashboardPage() {
  return (
    <div className="space-y-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">
            Becvort Mediação de Seguros
          </p>
          <h2 className="font-heading text-2xl font-medium tracking-tight">
            Overview
          </h2>
        </div>
        <Badge variant="secondary">
          <SparklesIcon />
          Demo workspace
        </Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <Card key={metric.label} size="sm">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {metric.label}
                </CardTitle>
                <metric.icon className="size-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-medium tracking-tight">
                {metric.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {metric.hint}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader>
            <CardTitle>No claims yet</CardTitle>
          </CardHeader>
          <CardContent className="flex min-h-52 flex-col items-center justify-center gap-3 rounded-lg border border-dashed text-center">
            <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <FileTextIcon className="size-5" />
            </span>
            <div>
              <p className="font-medium">The desk is ready</p>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">
                The claim intake and agent pipeline come next. This shell is
                wired to Better Auth, Postgres and the Effect runtime.
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Agent status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Worker</span>
                <Badge variant="outline">Idle</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Runs today</span>
                <span>0</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Last run</span>
                <span>Never</span>
              </div>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader>
              <CardTitle>Evals</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Suite</span>
                <Badge variant="outline">Not run</Badge>
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                Synthetic claim packets and regression metrics land here.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
