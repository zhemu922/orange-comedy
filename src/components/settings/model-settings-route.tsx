"use client";
import ModelSettingsPage from "@/components/settings/models/model-settings-page";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspacePaths, type ModelRole, type SettingsTab } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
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
  const { refreshProviders } = useWorkspace();
  return (
    <div className="module-view">
      <ModelSettingsPage
        key={`${tab}:${role}:${vendorId ?? ""}`}
        initialTab={tab}
        initialRole={role}
        initialVendorId={vendorId}
        embedded
        onNavigateTab={(next, kind) => {
          void refreshProviders();
          router.push(workspacePaths.models(next, kind));
        }}
        onBack={() => router.push(workspacePaths.projects)}
      />
    </div>
  );
}
