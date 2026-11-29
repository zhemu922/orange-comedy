import { SettingsEntry, type SettingsSearchParams } from "../_entry";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ tab: string }>;
  searchParams: Promise<SettingsSearchParams>;
}) {
  const { tab } = await params;
  return (
    <SettingsEntry
      pathname={`/settings/models/${encodeURIComponent(tab)}`}
      query={await searchParams}
    />
  );
}
