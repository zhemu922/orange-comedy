import type { EpisodeRecord } from "./types";

type EpisodeScript = Pick<EpisodeRecord, "id" | "script">;

export function scriptDraftStorageKey(projectId: string): string {
  return `orangecomedy:script-drafts:${projectId}`;
}

export function unsavedScriptDrafts(drafts: Record<string, string>, episodes: EpisodeScript[]) {
  return Object.fromEntries(
    episodes.flatMap((episode) => {
      const draft = drafts[episode.id];
      return typeof draft === "string" && draft !== episode.script ? [[episode.id, draft]] : [];
    }),
  );
}

export function recoverScriptDrafts(serialized: string | null, episodes: EpisodeScript[]) {
  if (!serialized) return {};
  try {
    const value: unknown = JSON.parse(serialized);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return unsavedScriptDrafts(value as Record<string, string>, episodes);
  } catch {
    return {};
  }
}
