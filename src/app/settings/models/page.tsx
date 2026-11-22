import ModelSettingsPage from "@/components/model-settings-page";
import type { ModelKind } from "@/lib/types";

const tabs = [
  "vendors",
  "catalog",
  "assignments",
  "comfyui",
  "logs",
  "text",
  "image",
  "video",
] as const;

export default async function ModelsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; kind?: string }>;
}) {
  const query = await searchParams;
  const initialTab = tabs.find((tab) => tab === query.tab) ?? "vendors";
  const initialRole: ModelKind | "video" =
    query.kind === "image" || query.kind === "video" ? query.kind : "text";
  return <ModelSettingsPage initialTab={initialTab} initialRole={initialRole} />;
}
