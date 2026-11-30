import Link from "next/link";
import {
  CheckCircle2Icon,
  FileTextIcon,
  FlaskConicalIcon,
  InboxIcon,
  ShieldAlertIcon,
  SparklesIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getDeskOverview } from "@/features/claims";
import { runQuery } from "@/lib/query";

const createdFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export default async function DashboardPage() {
  const overview = await runQuery(getDeskOverview());

  const metrics = [
    {
      label: "Open claims",
      value: overview.openClaims,
      hint: "Not closed or dead",
      icon: FileTextIcon,
    },
    {
      label: "Awaiting approval",
      value: overview.pendingApprovals,
      hint: "Emails and submissions",
      icon: CheckCircle2Icon,
    },
    {
      label: "Missing documents",
      value: overview.documentsPending,
      hint: "Waiting on the client",
      icon: InboxIcon,
    },
    {
      label: "Handover",
      value: overview.openEscalations,
      hint: "A person must decide",
      icon: ShieldAlertIcon,
    },
  ];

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
              <p
                data-testid={`dashboard-${metric.label
                  .toLowerCase()
                  .replaceAll(" ", "-")}`}
                className="text-3xl font-medium tracking-tight"
              >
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
            <CardTitle>Recent claims</CardTitle>
          </CardHeader>
          <CardContent>
            {overview.recentClaims.length === 0 ? (
              <p className="text-sm text-muted-foreground">No claims yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Claim</TableHead>
                    <TableHead>State</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview.recentClaims.map((claim) => (
                    <TableRow key={claim.id}>
                      <TableCell className="whitespace-normal">
                        <Link
                          href={`/claims/${claim.id}`}
                          className="font-medium hover:underline"
                        >
                          {claim.summary ?? "Untitled claim"}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{claim.stateLabel}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {createdFormat.format(claim.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="grid gap-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Queues</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Link
                href="/approvals"
                className="flex items-center justify-between hover:underline"
              >
                <span>Approvals</span>
                <Badge variant="secondary">{overview.pendingApprovals}</Badge>
              </Link>
              <Link
                href="/handover"
                className="flex items-center justify-between hover:underline"
              >
                <span>Handover</span>
                <Badge variant="secondary">{overview.openEscalations}</Badge>
              </Link>
            </CardContent>
          </Card>

          <Card size="sm">
            <CardHeader>
              <CardTitle>Evals</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <Link
                href="/evals"
                className="flex items-center justify-between hover:underline"
              >
                <span>Latest suite</span>
                <FlaskConicalIcon className="size-4 text-muted-foreground" />
              </Link>
              <p className="text-xs leading-5 text-muted-foreground">
                Synthetic claims and regression metrics.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
