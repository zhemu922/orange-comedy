import type { CharacterRecord, EpisodeRecord, ShotRecord, StoryBible } from "./types";
export const fieldSets = {
  storyBible: new Set<keyof StoryBible>([
    "logline",
    "world",
    "seasonArc",
    "visualContract",
    "audience",
  ]),
  episode: new Set<keyof EpisodeRecord>([
    "title",
    "hook",
    "outline",
    "foreshadowing",
    "cliffhanger",
    "script",
  ]),
  character: new Set<keyof CharacterRecord>([
    "name",
    "role",
    "age",
    "description",
    "personality",
    "motivation",
    "visualDescription",
    "turnaroundPrompt",
    "voice",
    "palette",
    "costume",
    "negativePrompt",
  ]),
  shot: new Set<keyof ShotRecord>([
    "sceneTitle",
    "description",
    "action",
    "composition",
    "camera",
    "dialogue",
    "sound",
    "imagePrompt",
    "videoPrompt",
    "duration",
  ]),
};

export type AssetKind = keyof typeof fieldSets;

export const characterEditableFields = [...fieldSets.character] as Array<keyof CharacterRecord>;
export const shotEditableFields = [...fieldSets.shot] as Array<keyof ShotRecord>;
export const episodeEditableFields = [...fieldSets.episode] as Array<keyof EpisodeRecord>;

export function fieldRevisionMaxLength(kind: AssetKind, field: string) {
  return kind === "episode"
    ? field === "script"
      ? 100000
      : 8000
    : kind === "storyBible"
      ? field === "logline" || field === "visualContract"
        ? 4000
        : field === "audience"
          ? 1000
          : 8000
      : 5000;
}

export function isAssetKind(value: unknown): value is AssetKind {
  return value === "storyBible" || value === "episode" || value === "character" || value === "shot";
}
export function isEditableAssetField(kind: AssetKind, field: string): boolean {
  const fields: ReadonlySet<string> = fieldSets[kind];
  return fields.has(field);
}
