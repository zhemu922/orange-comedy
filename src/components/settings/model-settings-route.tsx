"use client";

import ModelSettingsPage from "@/components/settings/models/model-settings-page";
import { workspacePaths, type ModelRole, type SettingsTab } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { startTransition } from "react";

export function ModelSettingsRoute({
  tab,
  role,
  vendorId,
}: {
  tab: SettingsTab;
  role: ModelRole;
  vendorId?: string;
}) {
  const router = useRouter();
  return (
    <div className="module-view">
      <ModelSettingsPage
        initialTab={tab}
        initialRole={role}
        initialVendorId={vendorId}
        embedded
        onNavigateTab={(next, kind) => {
          startTransition(() => {
            router.replace(workspacePaths.models(next, kind), { scroll: false });
          });
        }}
        onBack={() => {
          startTransition(() => {
            router.push(workspacePaths.projects);
          });
        }}
      />
    </div>
  );
}
