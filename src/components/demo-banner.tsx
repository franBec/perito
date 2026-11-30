import Link from "next/link";
import { FlaskConicalIcon } from "lucide-react";

import { env } from "@/lib/env";

export function DemoBanner() {
  if (!env.DEMO_MODE) {
    return null;
  }

  return (
    <div
      data-testid="demo-banner"
      className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b bg-muted/40 px-4 py-1.5 text-xs text-muted-foreground lg:px-6"
    >
      <span className="font-medium text-foreground">Demo mode</span>
      <span aria-hidden>·</span>
      <span>Synthetic data. No real client or insurer connection.</span>
      <Link
        href="/settings"
        className="ml-auto inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
      >
        <FlaskConicalIcon className="size-3" />
        Demo controls
      </Link>
    </div>
  );
}
