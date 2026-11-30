import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheckIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-toggle";
import { getSession } from "@/lib/session";

import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const session = await getSession();

  if (session) {
    redirect("/dashboard");
  }

  return (
    <main className="relative flex min-h-svh items-center justify-center bg-muted/40 px-6 py-12">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheckIcon className="size-4" />
          </span>
          <span className="text-base font-semibold tracking-tight">Perito</span>
        </Link>

        <Card>
          <CardHeader>
            <div className="mb-2">
              <Badge variant="secondary">Demo workspace</Badge>
            </div>
            <CardTitle>Enter the claims desk</CardTitle>
            <CardDescription>
              This demo uses a shared password. All data is synthetic. Get the
              password from the submission email.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Built for the FRANK Winter 2026 hackathon.
        </p>
      </div>
    </main>
  );
}
