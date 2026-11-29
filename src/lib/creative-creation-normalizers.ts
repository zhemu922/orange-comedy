import type { CreativeConversationMemory } from "./types";
import { MAX_EPISODE_DURATION_SECONDS, clampEpisodeDuration } from "./production-limits";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export type CreationDraft = {
  title: string;
  direction: string;
  genre: string;
  tone: string;
  visualStyle: string;
  episodeCount: number;
  targetDuration: number;
  aspectRatio: string;
};

export type CreationValues = {
  direction: string;
  title: string;
  genre: string;
  tone: string;
  visualStyle: string;
  episodeCount: number;
  targetDuration: number;
  aspectRatio: string;
};

export function validTranscript(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(-100).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if ((record.role !== "assistant" && record.role !== "user") || typeof record.text !== "string")
      return [];
    const source = isRecord(record.metadata) ? record.metadata : record;
    const metadata: Record<string, unknown> = {};
    if (Array.isArray(source.processSteps))
      metadata.processSteps = source.processSteps.slice(-60).flatMap((step) => {
        if (!step || typeof step !== "object") return [];
        const item = step as Record<string, unknown>;
        if (
          typeof item.id !== "string" ||
          typeof item.title !== "string" ||
          typeof item.detail !== "string"
        )
          return [];
        if (item.status !== "running" && item.status !== "completed" && item.status !== "failed")
          return [];
        return [
          {
            id: item.id.slice(0, 100),
            title: item.title.slice(0, 200),
            detail: item.detail.slice(0, 1000),
            status: item.status,
            ...(typeof item.toolName === "string" ? { toolName: item.toolName.slice(0, 120) } : {}),
          },
        ];
      });
    if (Array.isArray(source.quickReplies))
      metadata.quickReplies = source.quickReplies
        .filter((reply): reply is string => typeof reply === "string")
        .slice(0, 8)
        .map((reply) => reply.slice(0, 120));
    if (typeof source.agentLabel === "string") metadata.agentLabel = source.agentLabel.slice(0, 80);
    if (source.plan && typeof source.plan === "object" && !Array.isArray(source.plan)) {
      const plan = source.plan as Record<string, unknown>;
      metadata.plan = {
        title: typeof plan.title === "string" ? plan.title.slice(0, 80) : "",
        direction: typeof plan.direction === "string" ? plan.direction.slice(0, 2000) : "",
        genre: typeof plan.genre === "string" ? plan.genre.slice(0, 60) : "",
        tone: typeof plan.tone === "string" ? plan.tone.slice(0, 200) : "",
        visualStyle: typeof plan.visualStyle === "string" ? plan.visualStyle.slice(0, 200) : "",
        episodeCount:
          typeof plan.episodeCount === "number" && Number.isFinite(plan.episodeCount)
            ? plan.episodeCount
            : 0,
        targetDuration:
          typeof plan.targetDuration === "number" && Number.isFinite(plan.targetDuration)
            ? clampEpisodeDuration(plan.targetDuration)
            : 0,
        aspectRatio: plan.aspectRatio === "16:9" ? "16:9" : "9:16",
      };
    }
    if (source.research && typeof source.research === "object" && !Array.isArray(source.research)) {
      const research = source.research as Record<string, unknown>;
      const researchResults = Array.isArray(research.results)
        ? research.results.slice(0, 12).flatMap((candidate) => {
            if (!isRecord(candidate)) return [];
            const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
            const url = typeof candidate.url === "string" ? candidate.url.trim() : "";
            if (!title || !url) return [];
            try {
              if (!["http:", "https:"].includes(new URL(url).protocol)) return [];
            } catch {
              return [];
            }
            return [
              {
                title: title.slice(0, 240),
                url,
                snippet:
                  typeof candidate.snippet === "string" ? candidate.snippet.slice(0, 2000) : "",
                ...(typeof candidate.publishedAt === "string"
                  ? { publishedAt: candidate.publishedAt.slice(0, 80) }
                  : {}),
                ...(typeof candidate.query === "string"
                  ? { query: candidate.query.slice(0, 240) }
                  : {}),
              },
            ];
          })
        : [];
      metadata.research = {
        categoryLabel:
          typeof research.categoryLabel === "string"
            ? research.categoryLabel.slice(0, 80)
            : "公开资料",
        ...(typeof research.checkedAt === "string"
          ? { checkedAt: research.checkedAt.slice(0, 80) }
          : {}),
        ...(typeof research.note === "string" ? { note: research.note.slice(0, 600) } : {}),
        ...(typeof research.emptyMessage === "string"
          ? { emptyMessage: research.emptyMessage.slice(0, 600) }
          : {}),
        results: researchResults,
        sourceLinks: Array.isArray(research.sourceLinks)
          ? research.sourceLinks.slice(0, 6).flatMap((candidate) => {
              if (!isRecord(candidate)) return [];
              const label = typeof candidate.label === "string" ? candidate.label.trim() : "";
              const url = typeof candidate.url === "string" ? candidate.url.trim() : "";
              if (!label || !url) return [];
              try {
                if (!["http:", "https:"].includes(new URL(url).protocol)) return [];
              } catch {
                return [];
              }
              return [{ label: label.slice(0, 160), url }];
            })
          : [],
        errors: Array.isArray(research.errors)
          ? research.errors
              .filter((error): error is string => typeof error === "string")
              .slice(0, 4)
              .map((error) => error.slice(0, 600))
          : [],
      };
    }
    return [
      {
        role: record.role as "assistant" | "user",
        text: record.text.slice(0, 4000),
        metadata: Object.keys(metadata).length ? metadata : null,
      },
    ];
  });
}

function creationConfirmationText(message: string): string | null {
  if (
    /(?:改|调整|变更|换成|新增|增加|删除|不|别|暂|稍后|以后|晚点|等|取消|停|先把|先聊|先讨论|先分析|先看|不过|但是|[?？]|吗|么|能否|是否|可否|怎么|如何)/.test(
      message,
    )
  )
    return null;
  return message.replace(/[，,。.!！、；;：:\s“”"'‘’]/g, "");
}

export function userRequestedCreation(message: string) {
  const text = creationConfirmationText(message);
  if (!text) return false;
  return /^(?:(?:好的?|好啊|可以的?|行的?|没问题|确认|同意|对的?|那|就))*(?:(?:按|按照)(?:当前|这个|上述)?方案|按这个)?(?:(?:请|帮我|为我|直接|现在|就|马上|立即|确认|继续))*(?:开始(?:创作|生成|创建|制作)?|创作|创建(?:项目)?|生成(?:剧本|内容|项目)?|开写|制作|写剧本)(?:吧|啊|了)?$/.test(
    text,
  );
}

export function userConfirmedCreation(message: string, confirmationIsPending: boolean) {
  if (!confirmationIsPending) return false;
  const text = creationConfirmationText(message);
  if (!text) return false;
  return (
    userRequestedCreation(message) ||
    /^(?:好的?|好啊|可以的?|行的?|没问题|确认|同意|对的?|就按(?:当前|这个|上述)?方案)$/.test(text)
  );
}

export function normalizeCreativeBrief(
  value: unknown,
  fallback: CreativeConversationMemory | null,
): CreativeConversationMemory {
  const record = isRecord(value) ? value : {};
  const cleanList = (candidate: unknown, previous: string[] = []) =>
    Array.isArray(candidate)
      ? [
          ...new Set(
            candidate
              .filter((item): item is string => typeof item === "string")
              .map((item) => item.trim())
              .filter(Boolean),
          ),
        ]
          .slice(0, 40)
          .map((item) => item.slice(0, 500))
      : previous;
  return {
    confirmedFacts: cleanList(record.confirmedFacts, fallback?.confirmedFacts),
    workingAssumptions: cleanList(record.workingAssumptions, fallback?.workingAssumptions),
    openQuestions: cleanList(record.openQuestions, fallback?.openQuestions),
    summary:
      typeof record.summary === "string" && record.summary.trim()
        ? record.summary.trim().slice(0, 1_200)
        : (fallback?.summary ?? ""),
  };
}

export function assistantRequestsConfirmation(text: string) {
  return /(?:确认开始|回复.{0,12}(?:确认|开始)|(?:如果|若).{0,40}(?:合适|满意|没问题).{0,30}(?:回复|确认|开始)|是否.{0,24}(?:开始|创作|生成)|按此方案.{0,12}(?:开始|创作|生成)|确认后.{0,12}(?:开始|创作|生成))/s.test(
    text,
  );
}

export function parseEpisodeDuration(text: string): number | null {
  const match = text.match(
    /(?:(?:每集|单集|每期)\s*)?(?:(?:时长)?(?:大约|大概|约|为|控制在)\s*)?(\d{1,4}(?:\.\d+)?)\s*(小时|分钟|分|秒钟|秒)/,
  );
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2];
  const multiplier = unit === "小时" ? 3_600 : unit === "分钟" || unit === "分" ? 60 : 1;
  return Number.isFinite(amount) && amount > 0 ? amount * multiplier : null;
}

export function emptyCreationDraft(value: unknown): CreationDraft {
  const draft = isRecord(value) ? value : {};
  return {
    title: typeof draft.title === "string" ? draft.title : "",
    direction: typeof draft.direction === "string" ? draft.direction : "",
    genre: typeof draft.genre === "string" ? draft.genre : "",
    tone: typeof draft.tone === "string" ? draft.tone : "",
    visualStyle: typeof draft.visualStyle === "string" ? draft.visualStyle : "",
    episodeCount:
      typeof draft.episodeCount === "number" && Number.isFinite(draft.episodeCount)
        ? Math.max(1, Math.round(draft.episodeCount))
        : 0,
    targetDuration:
      typeof draft.targetDuration === "number" && Number.isFinite(draft.targetDuration)
        ? clampEpisodeDuration(draft.targetDuration)
        : 0,
    aspectRatio: draft.aspectRatio === "16:9" ? "16:9" : "9:16",
  };
}

export function makeCreationValues(
  draftValue: unknown,
  toolArgs: unknown,
  confirmedProposal: string,
): CreationValues {
  const draft = isRecord(draftValue) ? draftValue : {};
  const args = isRecord(toolArgs) ? toolArgs : {};
  const text = (key: string, fallback: string) => {
    const value = typeof draft[key] === "string" && draft[key].trim() ? draft[key] : args[key];
    return typeof value === "string" && value.trim() ? value.trim() : fallback;
  };
  const number = (key: string, fallback: number, minimum: number, maximum: number) => {
    const value = Number(draft[key] ?? args[key]);
    return Number.isFinite(value) && value > 0
      ? Math.min(maximum, Math.max(minimum, Math.round(value)))
      : fallback;
  };
  const direction = text("direction", "");
  if (direction.length < 8) throw new Error("故事方向尚未整理完成，请先继续对话确认故事核心。 ");
  const proposedEpisodeCount = confirmedProposal.match(/(?:按.{0,16})?(\d{1,3})\s*集/);
  const proposedDuration = parseEpisodeDuration(confirmedProposal);
  return {
    direction: direction.slice(0, 2_000),
    title: text("title", direction.slice(0, 32)).slice(0, 80),
    genre: text("genre", "剧情短剧").slice(0, 60),
    tone: text("tone", "情绪递进，节奏清晰").slice(0, 80),
    visualStyle: text("visualStyle", "原创影视动画风格，统一角色设计与电影化构图").slice(0, 200),
    episodeCount: proposedEpisodeCount
      ? Math.min(100, Math.max(1, Number(proposedEpisodeCount[1])))
      : number("episodeCount", 3, 1, 100),
    targetDuration:
      proposedDuration !== null
        ? clampEpisodeDuration(proposedDuration)
        : clampEpisodeDuration(number("targetDuration", 60, 15, MAX_EPISODE_DURATION_SECONDS)),
    aspectRatio: (draft.aspectRatio ?? args.aspectRatio) === "16:9" ? "16:9" : "9:16",
  };
}
