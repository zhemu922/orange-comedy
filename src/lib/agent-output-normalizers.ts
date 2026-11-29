import type {
  CharacterRecord,
  EpisodeRecord,
  ProjectRecord,
  ReviewReport,
  ShotRecord,
  StoryBible,
} from "./types";
import {
  MAX_EPISODE_DURATION_SECONDS,
  clampEpisodeDuration,
  maxShotsForEpisode,
} from "./production-limits";

export interface StoryPlan {
  bible: StoryBible;
  episodes: Array<
    Pick<
      EpisodeRecord,
      "number" | "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger" | "script"
    >
  >;
  characters: Array<Omit<CharacterRecord, "id" | "projectId" | "imagePath">>;
}

export type PlannedShot = Omit<
  ShotRecord,
  "id" | "projectId" | "episodeId" | "imagePath" | "videoPath" | "status"
> & { episodeNumber: number };

const string = (value: unknown, fallback = "") =>
  typeof value === "string" ? value.trim() : fallback;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export function normalizeStoryPlan(
  raw: Partial<StoryPlan>,
  project: ProjectRecord,
  options: {
    requireCharacterVisuals?: boolean;
    requireEpisodeOutlines?: boolean;
    requireCharacters?: boolean;
    episodeCount?: number;
    episodeNumberOffset?: number;
  } = {},
): StoryPlan {
  const bible = raw.bible;
  const rawEpisodes = list(raw.episodes);
  const rawCharacters = list(raw.characters);
  if (
    !bible ||
    !string(bible.logline) ||
    !string(bible.world) ||
    !string(bible.seasonArc) ||
    !string(bible.visualContract) ||
    !string(bible.audience)
  ) {
    throw new Error("故事架构 Agent 返回的故事圣经不完整，未写入示例内容。请重新生成。");
  }
  const episodeCount = options.episodeCount ?? project.episodeCount;
  if (options.requireEpisodeOutlines !== false && rawEpisodes.length < episodeCount)
    throw new Error(
      `故事架构 Agent 只返回 ${rawEpisodes.length}/${episodeCount} 集，未使用占位内容补齐。请重新生成。`,
    );
  if (options.requireCharacters !== false && rawCharacters.length === 0)
    throw new Error("故事架构 Agent 没有返回人物设定。请重新生成。");
  if (options.requireCharacters !== false && rawCharacters.length > 5)
    throw new Error(
      `角色设计返回了 ${rawCharacters.length} 人，当前创作模块最多支持 5 位主要角色；请合并次要角色后重试。`,
    );
  const episodes = rawEpisodes.slice(0, episodeCount).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    if (
      !["title", "hook", "outline", "foreshadowing", "cliffhanger"].every((key) =>
        string(item[key]),
      )
    ) {
      throw new Error(`第 ${index + 1} 集资料不完整，未使用模板补齐。请重新生成。`);
    }
    return {
      number: (options.episodeNumberOffset ?? 0) + index + 1,
      title: string(item.title),
      hook: string(item.hook),
      outline: string(item.outline),
      foreshadowing: string(item.foreshadowing),
      cliffhanger: string(item.cliffhanger),
      script: "",
    };
  });
  const characters = rawCharacters.map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const requiredFields =
      options.requireCharacters === false
        ? [
            "name",
            "role",
            "motivation",
            ...(options.requireCharacterVisuals === false ? [] : ["visualDescription"]),
          ]
        : [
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
          ];
    if (!requiredFields.every((key) => string(item[key]))) {
      throw new Error(
        `角色 ${index + 1} 缺少必填字段（${requiredFields.filter((key) => !string(item[key])).join("、")}）。请补全后重试。`,
      );
    }
    return {
      name: string(item.name),
      role: string(item.role),
      age: string(item.age),
      description: string(item.description),
      personality: string(item.personality),
      motivation: string(item.motivation),
      visualDescription: string(item.visualDescription),
      turnaroundPrompt: string(item.turnaroundPrompt),
      voice: string(item.voice),
      palette: string(item.palette),
      costume: string(item.costume),
      negativePrompt: string(item.negativePrompt),
    };
  });
  return {
    bible: {
      logline: string(bible.logline),
      world: string(bible.world),
      seasonArc: string(bible.seasonArc),
      visualContract: string(bible.visualContract),
      audience: string(bible.audience),
    },
    episodes,
    characters,
  };
}

function parseScriptTimeRanges(value: string): Array<{ start: number; end: number; line: string }> {
  const secondRanges = [
    ...value.matchAll(
      /^\s*(?:【|\[)\s*(\d+)\s*(?:秒)?\s*(?:-|–|—|至)\s*(\d+)\s*秒(?:\s*[|｜].*)?(?:】|\])\s*$/gm,
    ),
  ].map((match) => ({
    start: Number(match[1]),
    end: Number(match[2]),
    index: match.index ?? 0,
    line: match[0].trim(),
  }));
  const clockRanges = [
    ...value.matchAll(
      /^\s*(?:【|\[)\s*(\d{1,2}):(\d{2})\s*(?:-|–|—|至)\s*(\d{1,2}):(\d{2})(?:\s*[|｜].*)?(?:】|\])\s*$/gm,
    ),
  ].map((match) => ({
    start: Number(match[1]) * 60 + Number(match[2]),
    end: Number(match[3]) * 60 + Number(match[4]),
    index: match.index ?? 0,
    line: match[0].trim(),
  }));
  return [...secondRanges, ...clockRanges]
    .sort((a, b) => a.index - b.index)
    .map(({ start, end, line }) => ({ start, end, line }));
}

export function normalizeScript(raw: unknown, targetDuration?: number): string {
  const value =
    typeof raw === "string" ? raw : string((raw as { script?: unknown } | null)?.script);
  if (!value) throw new Error("编剧 Agent 未返回剧本正文，未写入示例文本。请重新生成。");
  const ranges = parseScriptTimeRanges(value);
  if (!ranges.length)
    throw new Error(
      "剧本没有按要求写出“【起始秒–结束秒】”时间轴，未保存这份不符合短剧制作格式的内容；请重试生成。",
    );
  if (
    ranges.some(
      ({ start, end }) => !Number.isInteger(start) || !Number.isInteger(end) || end <= start,
    )
  ) {
    throw new Error("剧本时间轴存在无效或倒置的时间范围，未保存；请重试生成。");
  }
  if (ranges[0].start !== 0) throw new Error("剧本时间轴必须从 0 秒开始，未保存；请重试生成。");
  const gap = ranges.find((range, index) => index > 0 && range.start !== ranges[index - 1].end);
  if (gap) throw new Error(`剧本时间轴在“${gap.line}”处不连续，未保存；请重试生成。`);
  if ((targetDuration ?? 0) >= 9 && ranges.length < 3)
    throw new Error("剧本时间段太少；本集至少需要 3 段可执行动作，未保存；请重试生成。");
  const durationLimit = targetDuration ? clampEpisodeDuration(targetDuration) : undefined;
  if (durationLimit && ranges[ranges.length - 1].end !== durationLimit) {
    throw new Error(
      `剧本时间轴结束于 ${ranges[ranges.length - 1].end} 秒，与本集 ${durationLimit} 秒规格不匹配，未保存；请调整到恰好 ${durationLimit} 秒后重试。`,
    );
  }
  return value.trim();
}

export function isScriptDurationValid(script: string, targetDuration: number): boolean {
  try {
    normalizeScript(script, clampEpisodeDuration(targetDuration));
    return true;
  } catch {
    return false;
  }
}

export function normalizeShots(
  raw: unknown,
  episodeNumber: number,
  maxShots = maxShotsForEpisode(MAX_EPISODE_DURATION_SECONDS),
): PlannedShot[] {
  const entries = list((raw as { shots?: unknown } | null)?.shots);
  if (entries.length === 0)
    throw new Error(`第 ${episodeNumber} 集分镜导演没有返回镜头数据，未生成占位分镜。`);
  if (entries.length > maxShots)
    throw new Error(
      `第 ${episodeNumber} 集分镜返回 ${entries.length} 镜，超过当前批次上限 ${maxShots} 镜。`,
    );
  return entries.map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const textFields = [
      "sceneTitle",
      "description",
      "action",
      "composition",
      "camera",
      "dialogue",
      "sound",
      "imagePrompt",
      "videoPrompt",
    ];
    const missing = textFields.filter(
      (key) =>
        typeof item[key] !== "string" ||
        ([
          "sceneTitle",
          "description",
          "action",
          "composition",
          "camera",
          "imagePrompt",
          "videoPrompt",
        ].includes(key) &&
          !string(item[key])),
    );
    const duration = Number(item.duration);
    if (missing.length || !Number.isFinite(duration) || duration < 2 || duration > 15) {
      throw new Error(
        `第 ${episodeNumber} 集第 ${index + 1} 镜缺少有效字段${missing.length ? `：${missing.join("、")}` : ""}${Number.isFinite(duration) && (duration < 2 || duration > 15) ? `；镜头时长 ${duration} 秒不在 2–15 秒范围内` : ""}。`,
      );
    }
    return {
      episodeNumber,
      number: index + 1,
      sceneTitle: string(item.sceneTitle),
      description: string(item.description),
      action: string(item.action),
      composition: string(item.composition),
      camera: string(item.camera),
      dialogue: string(item.dialogue),
      sound: string(item.sound),
      imagePrompt: string(item.imagePrompt),
      videoPrompt: string(item.videoPrompt),
      duration,
    };
  });
}

export function normalizeReview(raw: Partial<ReviewReport>): ReviewReport {
  const candidateScore = raw.score == null ? Number.NaN : Number(raw.score);
  if (!Number.isFinite(candidateScore) || !string(raw.summary))
    throw new Error("连续性审稿 Agent 未返回有效评分和总结；未生成虚构审稿结果。");
  return {
    score: Math.min(100, Math.max(0, candidateScore)),
    summary: string(raw.summary),
    issues: list(raw.issues)
      .slice(0, 20)
      .map((issue) => {
        const item = (issue ?? {}) as Record<string, unknown>;
        const severity = string(item.severity, "low");
        if (!["category", "issue", "evidence", "suggestion"].every((key) => string(item[key])))
          throw new Error("连续性审稿返回了缺少证据或建议的问题项。");
        return {
          severity: severity === "high" || severity === "medium" ? severity : "low",
          category: string(item.category),
          issue: string(item.issue),
          evidence: string(item.evidence),
          suggestion: string(item.suggestion),
        };
      }),
    strengths: list(raw.strengths)
      .map((entry) => string(entry))
      .filter(Boolean)
      .slice(0, 8),
  };
}
