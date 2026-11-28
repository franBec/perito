import Link from "next/link";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  FileSearchIcon,
  MailCheckIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/session";

const steps = [
  {
    icon: MailCheckIcon,
    title: "Reads the claim email",
    detail: "Policy, photos and invoice parsed with page citations.",
  },
  {
    icon: FileSearchIcon,
    title: "Finds the gap",
    detail: "Missing declaração amigável detected before the insurer sees it.",
  },
  {
    icon: CheckCircle2Icon,
    title: "Asks before it acts",
    detail: "Advisor approves the client email and the claim submission.",
  },
];

export default async function HomePage() {
  const session = await getSession();

  return (
    <main className="min-h-svh bg-background">
      <div className="mx-auto flex min-h-svh max-w-6xl flex-col px-6 py-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <ShieldCheckIcon className="size-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">Perito</span>
          </Link>
          <Button asChild variant="outline" size="sm">
            <Link href={session ? "/dashboard" : "/login"}>
              {session ? "Open dashboard" : "Enter demo"}
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        </header>

        <section className="grid flex-1 items-center gap-12 py-16 lg:grid-cols-[1.1fr_0.9fr] lg:py-24">
          <div className="max-w-2xl">
            <Badge variant="secondary" className="mb-5">
              <SparklesIcon />
              FRANK Winter 2026 · Software Engineer
            </Badge>
            <h1 className="text-balance font-heading text-5xl leading-[0.95] font-medium tracking-tight sm:text-6xl">
              The claims desk that shows its work.
            </h1>
            <p className="mt-6 max-w-xl text-pretty text-lg leading-8 text-muted-foreground">
              Perito is an AI claims operator for insurance advisors. It reads
              the packet, chases missing evidence, checks the policy, fills the
              form and stops for a human before anything leaves the desk.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href={session ? "/dashboard" : "/login"}>
                  {session ? "Open the claims desk" : "Enter the demo"}
                  <ArrowRightIcon data-icon="inline-end" />
                </Link>
              </Button>
              <span className="text-sm text-muted-foreground">
                Synthetic data only. No real client information.
              </span>
            </div>
          </div>

          <Card className="w-full max-w-md justify-self-end">
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle>Claim CL-2026-0042</CardTitle>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Auto collision · Atlântica Seguros
                  </p>
                </div>
                <Badge variant="outline">In review</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {steps.map((step) => (
                <div key={step.title} className="flex gap-3">
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <step.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">{step.title}</p>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {step.detail}
                    </p>
                  </div>
                </div>
              ))}
              <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                Waiting for advisor approval. Nothing was sent.
              </div>
            </CardContent>
          </Card>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t pt-6 text-sm text-muted-foreground">
          <span>Perito · demo build</span>
          <span>English UI · PT-PT client messages</span>
        </footer>
      </div>
    </main>
  );
}
