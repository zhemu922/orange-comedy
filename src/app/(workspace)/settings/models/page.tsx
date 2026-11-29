import { SettingsEntry, type SettingsSearchParams } from "./_entry";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SettingsSearchParams>;
}) {
  return <SettingsEntry pathname="/settings/models" query={await searchParams} />;
}
