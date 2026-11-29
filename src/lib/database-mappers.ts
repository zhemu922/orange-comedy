import type {
  CharacterRecord,
  EpisodeRecord,
  ProjectRecord,
  ReviewReport,
  ShotRecord,
  StoryBible,
} from "./types";
import { MAX_EPISODE_DURATION_SECONDS, clampEpisodeDuration } from "./production-limits";

export function parseJson<T>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

export function mapProject(row: Record<string, unknown>): ProjectRecord {
  const creativeBrief = parseJson<ProjectRecord["creativeBrief"]>(
    row.creative_brief_json as string | null,
  );
  return {
    id: String(row.id),
    title: String(row.title),
    direction: String(row.direction),
    genre: String(row.genre ?? ""),
    tone: String(row.tone ?? ""),
    visualStyle: String(row.visual_style ?? ""),
    aspectRatio: String(row.aspect_ratio ?? "9:16"),
    episodeCount: Number(row.episode_count ?? 1),
    targetDuration: clampEpisodeDuration(
      Number(row.target_duration ?? MAX_EPISODE_DURATION_SECONDS),
    ),
    status: row.status as ProjectRecord["status"],
    creativeBrief,
    generationMode: row.generation_mode as ProjectRecord["generationMode"],
    finalVideoPath: row.final_video_path ? String(row.final_video_path) : null,
    storyBible: parseJson<StoryBible>(row.story_bible_json as string | null),
    review: parseJson<ReviewReport>(row.review_json as string | null),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapEpisode(row: Record<string, unknown>): EpisodeRecord {
  return {
    finalVideoPath: row.final_video_path ? String(row.final_video_path) : null,
    id: String(row.id),
    projectId: String(row.project_id),
    number: Number(row.number),
    title: String(row.title),
    hook: String(row.hook ?? ""),
    outline: String(row.outline ?? ""),
    foreshadowing: String(row.foreshadowing ?? ""),
    cliffhanger: String(row.cliffhanger ?? ""),
    script: String(row.script ?? ""),
    status: String(row.status ?? "draft"),
  };
}

export function mapCharacter(row: Record<string, unknown>): CharacterRecord {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    name: String(row.name),
    role: String(row.role ?? ""),
    age: String(row.age ?? ""),
    description: String(row.description ?? ""),
    personality: String(row.personality ?? ""),
    motivation: String(row.motivation ?? ""),
    visualDescription: String(row.visual_description ?? ""),
    turnaroundPrompt: String(row.turnaround_prompt ?? ""),
    voice: String(row.voice ?? ""),
    palette: String(row.palette ?? ""),
    costume: String(row.costume ?? ""),
    negativePrompt: String(row.negative_prompt ?? ""),
    imagePath: row.image_path ? String(row.image_path) : null,
  };
}

export function mapShot(row: Record<string, unknown>): ShotRecord {
  return {
    id: String(row.id),
    episodeId: String(row.episode_id),
    projectId: String(row.project_id),
    number: Number(row.number),
    sceneTitle: String(row.scene_title ?? ""),
    description: String(row.description ?? ""),
    action: String(row.action ?? ""),
    composition: String(row.composition ?? ""),
    camera: String(row.camera ?? ""),
    dialogue: String(row.dialogue ?? ""),
    sound: String(row.sound ?? ""),
    imagePrompt: String(row.image_prompt ?? ""),
    videoPrompt: String(row.video_prompt ?? ""),
    duration: Number(row.duration ?? 5),
    imagePath: row.image_path ? String(row.image_path) : null,
    videoPath: row.video_path ? String(row.video_path) : null,
    status: String(row.status ?? "prompt_ready"),
  };
}
