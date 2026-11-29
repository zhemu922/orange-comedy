import "server-only";

import { normalizeScript, type StoryPlan } from "@/lib/agents";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import type { ProjectRecord } from "@/lib/types";

import { screenwritingInstruction } from "@/lib/prompts/screenwriting";
import { executeSkill } from "./skill-execution";
const SCRIPTWRITER_STREAM_TIMEOUT_MS = 115_000;

type ScreenwritingInput = {
  jobId: string;
  project: ProjectRecord;
  episode: StoryPlan["episodes"][number];
  storyBible: NonNullable<ProjectRecord["storyBible"]>;
  characters: unknown[];
  previousEpisodeEnds: Array<{
    number: number;
    title: string;
    ending: string;
    previousScriptEnding: string;
  }>;
  model: NonNullable<ReturnType<typeof getModelProfile>>;
  skill: ReturnType<typeof getCreativeSkill> | undefined;
};
export async function writeEpisodeScript({
  jobId,
  project,
  episode,
  storyBible,
  characters,
  previousEpisodeEnds,
  model,
  skill,
}: ScreenwritingInput) {
  const isFinalEpisode = episode.number === project.episodeCount;
  const raw = await executeSkill<unknown>(
    jobId,
    "screenwriter",
    32,
    "screenwriting",
    screenwritingInstruction(episode.number, project.episodeCount, project.targetDuration),
    {
      direction: project.direction,
      creativeBrief: project.creativeBrief,
      storyBible: storyBible,
      characters: characters,
      episode: {
        ...episode,
        productionContract: {
          targetDurationSeconds: project.targetDuration,
          aspectRatio: project.aspectRatio,
          isFinalEpisode,
        },
      },
      previousEpisodeEnds,
      targetDuration: project.targetDuration,
    },
    model,
    skill,
    { streamTimeoutMs: SCRIPTWRITER_STREAM_TIMEOUT_MS },
  );
  return normalizeScript(raw, project.targetDuration);
}
