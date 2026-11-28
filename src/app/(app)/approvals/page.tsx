import { CheckCircle2Icon } from "lucide-react";

import { PagePlaceholder } from "@/components/page-placeholder";

export default function ApprovalsPage() {
  return (
    <div className="space-y-6">
      <div className="px-4 lg:px-6">
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Approvals
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Human gates for client emails and claim submissions.
        </p>
      </div>
      <PagePlaceholder
        icon={CheckCircle2Icon}
        title="Nothing waiting"
        description="When the agent needs a decision, it stops here with the reason, the evidence and a proposed next action."
      />
    </div>
  );
}
