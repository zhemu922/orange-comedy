import { redirect } from "next/navigation";
import { resolveWorkspaceRoute } from "@/lib/workspace-routes";
import { ModelSettingsRoute } from "@/components/settings/model-settings-route";

export type SettingsSearchParams = Record<string, string | string[] | undefined>;

export function SettingsEntry({
  pathname,
  query,
}: {
  pathname: string;
  query: SettingsSearchParams;
}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") search.set(key, value);
  }
  const route = resolveWorkspaceRoute(pathname, search.toString());
  if (route.redirectTo) redirect(route.redirectTo);
  return (
    <ModelSettingsRoute
      tab={route.modelTab}
      role={route.modelRole}
      vendorId={route.modelVendorId}
    />
  );
}
