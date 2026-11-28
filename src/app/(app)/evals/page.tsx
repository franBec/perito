import { FlaskConicalIcon } from "lucide-react";

import { PagePlaceholder } from "@/components/page-placeholder";

export default function EvalsPage() {
  return (
    <div className="space-y-6">
      <div className="px-4 lg:px-6">
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Evals
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Synthetic cases, regression metrics and trace comparisons.
        </p>
      </div>
      <PagePlaceholder
        icon={FlaskConicalIcon}
        title="No eval run yet"
        description="The suite will cover clean claims, missing documents, injuries, policy mismatches, exclusions and prompt injection."
      />
    </div>
  );
}
