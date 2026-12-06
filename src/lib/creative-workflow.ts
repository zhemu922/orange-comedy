import type { JobRecord, ProjectBundle } from "./types";

export const creativeCheckpoints = {
  awaiting_story_review: {
    title: "故事与人物已保存，请确认创作方向",
    description: "先检查故事大纲、分集节奏和人物设定。确认后只编写首集剧本。",
    action: "确认方向，编写首集",
    resumeStage: "screenwriter",
    section: "story",
  },
  awaiting_first_episode_review: {
    title: "首集剧本已保存，请检查风格与节奏",
    description: "可以先修改并保存首集；确认后补写其余分集。",
    action: "确认首集，续写全季",
    resumeStage: "screenwriter",
    section: "script",
  },
  awaiting_scripts_review: {
    title: "全季剧本已保存，请确认后再拆分镜",
    description: "先检查分集剧本。确认后生成分镜与审稿报告；图片和视频仍需单独启动。",
    action: "确认剧本，生成分镜",
    resumeStage: "storyboard_director",
    section: "script",
  },
} as const;

export type CreativeCheckpoint = keyof typeof creativeCheckpoints;
export type CreativeStopAfter = "first_episode" | "scripts" | "storyboard";

export function getCreativeStopAfter(job: JobRecord): CreativeStopAfter {
  if (job.stage === "awaiting_story_review") return "first_episode";
  if (job.stage === "awaiting_first_episode_review") return "scripts";
  if (job.stage === "awaiting_scripts_review") return "storyboard";
  const saved = job.payload?.stopAfter;
  return saved === "first_episode" || saved === "storyboard" ? saved : "scripts";
}

export function getCreativeCheckpoint(job?: JobRecord) {
  if (!job || job.kind !== "creative" || job.status !== "completed") return null;
  return Object.hasOwn(creativeCheckpoints, job.stage)
    ? creativeCheckpoints[job.stage as CreativeCheckpoint]
    : null;
}

export function getCreativeResumeStage(
  job: JobRecord,
  relatedJobs: ReadonlyArray<JobRecord> = [],
): string | null {
  const jobsById = new Map(relatedJobs.map((item) => [item.id, item]));
  jobsById.set(job.id, job);
  const visited = new Set<string>();
  let current: JobRecord | undefined = job;

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const checkpoint = getCreativeCheckpoint(current);
    if (checkpoint) return checkpoint.resumeStage;
    if (current.kind !== "creative") return null;

    if (current.status === "failed") {
      const lastRunning = [...current.events].reverse().find((event) => event.status === "running");
      if (lastRunning) {
        if (
          ["screenwriter", "storyboard_director", "continuity_editor"].includes(lastRunning.stage)
        )
          return lastRunning.stage;
        // A task that reached a workflow stage must not silently resume an older stage.
        if (lastRunning.stage !== "queued") return null;
      }
    } else if (current.id === job.id) {
      return null;
    }

    const parentId: unknown = current.payload?.resumeFromJobId;
    current = typeof parentId === "string" ? jobsById.get(parentId) : undefined;
  }

  return null;
}

export function getCreativeFailureEpisodeNumber(
  job?: JobRecord,
  relatedJobs: ReadonlyArray<JobRecord> = [],
): number | null {
  if (!job || job.kind !== "creative") return null;
  const jobsById = new Map(relatedJobs.map((item) => [item.id, item]));
  jobsById.set(job.id, job);
  const visited = new Set<string>();
  let current: JobRecord | undefined = job;

  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    const failedEpisode = current.error?.match(/第\s*(\d+)\s*集/)?.[1];
    if (failedEpisode) return Number(failedEpisode);
    const storyboardEvent = [...current.events]
      .reverse()
      .find(
        (event) => event.stage === "storyboard_director" && /第\s*\d+\s*集/.test(event.message),
      );
    const eventEpisode = storyboardEvent?.message.match(/第\s*(\d+)\s*集/)?.[1];
    if (eventEpisode) return Number(eventEpisode);

    const parentId: unknown = current.payload?.resumeFromJobId;
    current = typeof parentId === "string" ? jobsById.get(parentId) : undefined;
  }

  return null;
}

// A retry must retain the original task's scope and must never rebuild creative assets.
export function getMediaRetry(job: JobRecord, project: ProjectBundle) {
  if (job.status !== "failed" || job.projectId !== project.id) return null;
  if (job.kind === "character_image") {
    const id = job.payload?.characterId;
    return typeof id === "string" && project.characters.some((asset) => asset.id === id)
      ? { kind: "character" as const, id }
      : null;
  }
  if (job.kind === "shot_image") {
    const id = job.payload?.shotId;
    return typeof id === "string" && project.shots.some((asset) => asset.id === id)
      ? { kind: "shot" as const, id }
      : null;
  }
  if (job.kind !== "video_render") return null;
  const requested = job.payload?.shotIds;
  // Legacy jobs with no saved scope cannot be safely retried as a whole-project task.
  if (!Array.isArray(requested) || !requested.length) return null;
  if (requested.some((id) => typeof id !== "string" || !project.shots.some((s) => s.id === id)))
    return null;
  const provider = job.payload?.provider;
  if (provider !== "comfyui" && provider !== "video-model") return null;
  return {
    kind: "video" as const,
    provider: provider as "comfyui" | "video-model",
    shotIds: requested as string[],
    assembleOnly: job.payload?.assembleOnly === true,
    episodeId: typeof job.payload?.episodeId === "string" ? job.payload.episodeId : undefined,
  };
}
