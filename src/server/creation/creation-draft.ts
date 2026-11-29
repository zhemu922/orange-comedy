import type { CreationDraft } from "../../lib/creative-creation-normalizers";
import { parseEpisodeDuration } from "../../lib/creative-creation-normalizers";
import { MAX_EPISODE_DURATION_SECONDS, clampEpisodeDuration } from "../../lib/production-limits";

type ConversationHistoryEntry = {
  role: "assistant" | "user";
  text: string;
};

type MergeCreationDraftInput = {
  modelDraft: unknown;
  currentDraft: unknown;
  fallbackDirection: string;
  message: string;
  reply: string;
  confirmedTurn: boolean;
  confirmedProposal: string;
  history: ConversationHistoryEntry[];
};

type MergeCreationDraftResult = {
  draft: CreationDraft;
  durationWasCapped: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function mergeCreationDraft({
  modelDraft,
  currentDraft,
  fallbackDirection,
  message,
  reply,
  confirmedTurn,
  confirmedProposal,
  history,
}: MergeCreationDraftInput): MergeCreationDraftResult {
  const model = isRecord(modelDraft) ? modelDraft : {};
  const current = isRecord(currentDraft) ? currentDraft : {};
  const textValue = (key: string, fallback: string, limit: number) =>
    typeof model[key] === "string"
      ? (model[key] as string).trim().slice(0, limit)
      : typeof current[key] === "string"
        ? current[key]
        : fallback;
  const episodeCount =
    typeof model.episodeCount === "number" && Number.isFinite(model.episodeCount)
      ? Math.min(100, Math.max(1, Math.round(model.episodeCount)))
      : typeof current.episodeCount === "number"
        ? current.episodeCount
        : 0;
  const targetDuration =
    typeof model.targetDuration === "number" && Number.isFinite(model.targetDuration)
      ? clampEpisodeDuration(model.targetDuration)
      : typeof current.targetDuration === "number"
        ? clampEpisodeDuration(current.targetDuration)
        : 0;
  const aspectRatio =
    model.aspectRatio === "16:9" || model.aspectRatio === "9:16"
      ? model.aspectRatio
      : current.aspectRatio === "16:9" || current.aspectRatio === "9:16"
        ? current.aspectRatio
        : "9:16";
  const explicitDuration =
    parseEpisodeDuration(message) ??
    parseEpisodeDuration(reply) ??
    (confirmedTurn ? parseEpisodeDuration(confirmedProposal) : null) ??
    [...history]
      .reverse()
      .filter((entry) => entry.role === "user")
      .map((entry) => parseEpisodeDuration(entry.text))
      .find((duration) => duration !== null) ??
    null;

  const draft: CreationDraft = {
    title: textValue("title", "", 80),
    direction: textValue("direction", fallbackDirection, 2_000),
    genre: textValue("genre", "", 40),
    tone: textValue("tone", "", 200),
    visualStyle: textValue("visualStyle", "", 200),
    episodeCount,
    targetDuration:
      explicitDuration === null ? targetDuration : clampEpisodeDuration(explicitDuration),
    aspectRatio,
  };
  const durationWasCapped = [model.targetDuration, current.targetDuration, explicitDuration].some(
    (duration) => typeof duration === "number" && duration > MAX_EPISODE_DURATION_SECONDS,
  );

  return { draft, durationWasCapped };
}
