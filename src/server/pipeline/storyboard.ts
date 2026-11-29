import "server-only";

import { normalizeShots, type PlannedShot } from "@/lib/agents";
import { setJobProgress } from "@/lib/database";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import {
  MAX_STORYBOARD_SHOT_SECONDS,
  MIN_STORYBOARD_SHOT_SECONDS,
  storyboardBatchDuration,
  validateStoryboardTiming,
} from "@/lib/storyboard-timing";
import type { ProjectRecord } from "@/lib/types";
import { createHash } from "node:crypto";

import { executeSkill } from "./skill-execution";
const STORYBOARD_BATCH_MAX_CHARS = 100;
const STORYBOARD_STREAM_TIMEOUT_MS = 75_000;

export const storyboardScriptHash = (script: string) =>
  createHash("sha256").update(script).digest("hex").slice(0, 16);

type StoryboardBatch = { script: string; contextBefore: string; contextAfter: string };

export function splitStoryboardScript(script: string, targetDuration?: number): StoryboardBatch[] {
  const normalized = script.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const pieces = normalized
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) => {
      const segments: string[] = [];
      let remaining = paragraph;
      while (remaining.length > STORYBOARD_BATCH_MAX_CHARS) {
        const window = remaining.slice(0, STORYBOARD_BATCH_MAX_CHARS);
        const punctuation = Math.max(
          window.lastIndexOf("。"),
          window.lastIndexOf("！"),
          window.lastIndexOf("？"),
          window.lastIndexOf("；"),
          window.lastIndexOf("!"),
          window.lastIndexOf("?"),
          window.lastIndexOf(";"),
        );
        const breakAt =
          punctuation >= STORYBOARD_BATCH_MAX_CHARS * 0.55
            ? punctuation + 1
            : STORYBOARD_BATCH_MAX_CHARS;
        segments.push(remaining.slice(0, breakAt).trim());
        remaining = remaining.slice(breakAt).trim();
      }
      if (remaining) segments.push(remaining);
      return segments;
    });

  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;
  for (const piece of pieces) {
    if (current.length && currentLength + piece.length + 2 > STORYBOARD_BATCH_MAX_CHARS) {
      chunks.push(current.join("\n\n"));
      current = [];
      currentLength = 0;
    }
    current.push(piece);
    currentLength += piece.length + (current.length > 1 ? 2 : 0);
  }
  if (current.length) chunks.push(current.join("\n\n"));

  // Keep legacy checkpoint boundaries when no duration is supplied. New runs merge
  // tiny batches rather than reserving more minimum-duration shots than can fit.
  if (targetDuration !== undefined) {
    const maxBatches = Math.max(1, Math.floor(targetDuration / MIN_STORYBOARD_SHOT_SECONDS));
    while (chunks.length > maxBatches) {
      let mergeAt = 0;
      for (let index = 1; index < chunks.length - 1; index += 1) {
        if (
          chunks[index].length + chunks[index + 1].length <
          chunks[mergeAt].length + chunks[mergeAt + 1].length
        ) {
          mergeAt = index;
        }
      }
      chunks.splice(mergeAt, 2, `${chunks[mergeAt]}\n\n${chunks[mergeAt + 1]}`);
    }
  }

  return chunks.map((batch, index) => ({
    script: batch,
    contextBefore: index > 0 ? chunks[index - 1].slice(-72) : "",
    contextAfter: index < chunks.length - 1 ? chunks[index + 1].slice(0, 72) : "",
  }));
}

function storyboardContext(
  project: Pick<ProjectRecord, "storyBible" | "creativeBrief">,
  characters: Array<{
    name: string;
    role: string;
    age: string;
    visualDescription: string;
    costume: string;
    palette: string;
  }>,
  scriptSegment: string,
) {
  const mentioned = characters.filter((character) => scriptSegment.includes(character.name));
  const selected = mentioned.length ? mentioned : characters.slice(0, 4);
  return {
    creativeBrief: project.creativeBrief,
    storyBible: project.storyBible
      ? {
          logline: project.storyBible.logline,
          world: project.storyBible.world.slice(0, 500),
          visualContract: project.storyBible.visualContract.slice(0, 500),
        }
      : null,
    characters: selected.map(({ name, role, age, visualDescription, costume, palette }) => ({
      name,
      role,
      age,
      visualDescription: visualDescription.slice(0, 240),
      costume: costume.slice(0, 160),
      palette: palette.slice(0, 100),
    })),
  };
}

const storyboardPrompt = (
  episodeNumber: number,
  batchIndex: number,
  total: number,
  aspectRatio: string,
  targetDuration: number,
  maxShots: number,
) =>
  `只把给定剧本片段转为分镜，严禁扩写。最多 ${maxShots} 镜；覆盖本段关键行动，不逐句切台词。输出 JSON：{"shots":[{"sceneTitle":"","description":"","action":"","composition":"","camera":"","dialogue":"","sound":"","imagePrompt":"","videoPrompt":"","duration":5}]}。所有字段用短句；对白逐字引用并写说话者，无对白填空。imagePrompt 写单帧画面，videoPrompt 写一个动作和结果。不得添加剧情、人物或物件；保持动作、持物连续。每镜必须是 2–15 秒的整数，所有 duration 相加必须恰好等于 ${targetDuration} 秒，不可多也不可少。输出前自行核算，合理安排动作与对白，不得靠加速对白凑时长。上下文仅供衔接，不得重复生成。画幅 ${aspectRatio}。第 ${episodeNumber} 集，片段 ${batchIndex + 1}/${total}。`;

function splitStoryboardRetryText(text: string): [string, string] | null {
  const normalized = text.trim();
  if (normalized.length < 45) return null;
  const midpoint = Math.floor(normalized.length / 2);
  const min = Math.floor(normalized.length * 0.32);
  const max = Math.ceil(normalized.length * 0.68);
  const boundaries = [...normalized.matchAll(/[。！？；，,\n]/g)]
    .map((match) => (match.index ?? -1) + 1)
    .filter((index) => index >= min && index <= max);
  const splitAt =
    boundaries.sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint))[0] ?? midpoint;
  const first = normalized.slice(0, splitAt).trim();
  const second = normalized.slice(splitAt).trim();
  return first && second ? [first, second] : null;
}

type StoryboardContext = {
  episodeNumber: number;
  episodeTitle: string;
  project: Pick<ProjectRecord, "storyBible" | "aspectRatio" | "creativeBrief">;
  characters: Array<{
    name: string;
    role: string;
    age: string;
    visualDescription: string;
    costume: string;
    palette: string;
  }>;
  batch: StoryboardBatch;
  batchIndex: number;
  totalBatches: number;
  targetDuration: number;
  precedingShots: Array<
    Pick<
      PlannedShot,
      "sceneTitle" | "description" | "action" | "composition" | "camera" | "dialogue" | "duration"
    >
  >;
  jobId: string;
  progress: number;
  model: NonNullable<ReturnType<typeof getModelProfile>>;
  skill: ReturnType<typeof getCreativeSkill>;
};

export async function generateStoryboardBatch(
  context: StoryboardContext,
  depth = 0,
): Promise<PlannedShot[]> {
  const {
    episodeNumber,
    episodeTitle,
    project,
    characters,
    batch,
    batchIndex,
    totalBatches,
    targetDuration,
    precedingShots,
    jobId,
    progress,
    model,
    skill,
  } = context;
  const maxShots = Math.min(
    Math.floor(targetDuration / MIN_STORYBOARD_SHOT_SECONDS),
    Math.max(2, Math.ceil(targetDuration / MAX_STORYBOARD_SHOT_SECONDS)),
  );
  if (maxShots < 1) throw new Error("当前分镜片段没有足够的时长预算，未发起模型请求。");
  const prompt = storyboardPrompt(
    episodeNumber,
    batchIndex,
    totalBatches,
    project.aspectRatio,
    targetDuration,
    maxShots,
  );
  try {
    let correction: { reason: string; previousOutput: unknown } | undefined;
    for (let outputAttempt = 0; outputAttempt < 2; outputAttempt += 1) {
      const raw = await executeSkill<unknown>(
        jobId,
        "storyboard_director",
        progress,
        "storyboard",
        prompt,
        {
          ...storyboardContext(project, characters, batch.script),
          episode: { number: episodeNumber, title: episodeTitle },
          scriptSegment: batch.script,
          contextBefore: batch.contextBefore.slice(-72),
          contextAfter: batch.contextAfter.slice(0, 72),
          precedingShots: precedingShots.slice(-2).map((shot) => ({
            sceneTitle: shot.sceneTitle.slice(0, 60),
            description: shot.description.slice(0, 100),
            action: shot.action.slice(0, 80),
            composition: shot.composition.slice(0, 80),
            camera: shot.camera.slice(0, 50),
            dialogue: shot.dialogue.slice(0, 100),
            duration: shot.duration,
          })),
          targetDuration,
          ...(correction ? { correction } : {}),
        },
        model,
        skill,
        {
          streamTimeoutMs: STORYBOARD_STREAM_TIMEOUT_MS,
          maxOutputTokens: Math.max(1_500, maxShots * 750),
        },
      );
      try {
        const shots = normalizeShots(raw, episodeNumber, maxShots);
        validateStoryboardTiming(shots, targetDuration);
        return shots;
      } catch (error) {
        if (outputAttempt > 0) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        correction = { reason, previousOutput: raw };
        setJobProgress(jobId, {
          status: "running",
          stage: "storyboard_director",
          progress,
          message: `第 ${episodeNumber} 集分镜片段未通过校验，正在重新生成`,
          detail: `${reason} 本批尚未保存，将按 ${targetDuration} 秒预算自动校正一次。`,
        });
      }
    }
    throw new Error("分镜片段未通过校验，本批未保存。");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const parts =
      depth < 2 && targetDuration >= 4 && /秒内没有收到(?:首个|后续)/.test(message)
        ? splitStoryboardRetryText(batch.script)
        : null;
    if (!parts) throw error;
    setJobProgress(jobId, {
      status: "running",
      stage: "storyboard_director",
      progress,
      message: `第 ${episodeNumber} 集分镜响应慢，已自动缩小片段重试（第 ${depth + 1} 次）`,
      agentName: skill.agent,
      skillId: skill.id,
      toolName: "llm.chat.completions",
      detail: `原片段约 ${batch.script.length} 字；拆分后分别生成并合并，降低单次等待。`,
    });
    const [firstText, secondText] = parts;
    const firstTarget = storyboardBatchDuration(
      [{ script: firstText }, { script: secondText }],
      0,
      targetDuration,
      0,
    );
    const firstShots = await generateStoryboardBatch(
      {
        ...context,
        batch: {
          script: firstText,
          contextBefore: batch.contextBefore,
          contextAfter: secondText.slice(0, 72),
        },
        targetDuration: firstTarget,
        precedingShots,
      },
      depth + 1,
    );
    const secondShots = await generateStoryboardBatch(
      {
        ...context,
        batch: {
          script: secondText,
          contextBefore: firstText.slice(-72),
          contextAfter: batch.contextAfter,
        },
        targetDuration: targetDuration - firstTarget,
        precedingShots: [...precedingShots, ...firstShots],
      },
      depth + 1,
    );
    return [...firstShots, ...secondShots];
  }
}
