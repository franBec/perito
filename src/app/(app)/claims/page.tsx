import { FileTextIcon } from "lucide-react";

import { PagePlaceholder } from "@/components/page-placeholder";

export default function ClaimsPage() {
  return (
    <div className="space-y-6">
      <div className="px-4 lg:px-6">
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Claims
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Intake, documents, coverage checks and claim forms.
        </p>
      </div>
      <PagePlaceholder
        icon={FileTextIcon}
        title="Claim intake comes next"
        description="Upload a claim packet, extract the facts with page citations, and watch the agent move through the checklist."
      />
    </div>
  );
}
