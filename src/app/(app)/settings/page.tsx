import { Settings2Icon } from "lucide-react";

import { PagePlaceholder } from "@/components/page-placeholder";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div className="px-4 lg:px-6">
        <h2 className="font-heading text-2xl font-medium tracking-tight">
          Settings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Demo controls, insurer checklists and adapter configuration.
        </p>
      </div>
      <PagePlaceholder
        icon={Settings2Icon}
        title="Settings come later"
        description="Demo reset, mock adapters and insurer checklists will be configurable here."
      />
    </div>
  );
}
