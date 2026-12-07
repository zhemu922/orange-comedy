import "server-only";

import type { ModelProfile } from "../types";

export type ConfiguredProfile = ModelProfile & { apiKey: string };

export type TransportHooks = {
  onText?: (text: string) => void;
  onChunk?: (text: string, totalChars: number) => void;
  onActivity?: () => void;
  onResetText?: () => void;
  onReconnect?: (event: { attempt: number; maxAttempts: number; reason: string }) => void;
};

export type CompletionToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type { TokenUsageReport } from "./usage";

export type CompletionResult = {
  content: string;
  toolCalls: CompletionToolCall[];
  usage?: import("./usage").TokenUsageReport | null;
};

export function modelGenerationLimits(model: string, maxOutputTokens?: number) {
  if (!maxOutputTokens) return {};
  return /^gpt-5/i.test(model)
    ? { max_completion_tokens: maxOutputTokens, reasoning_effort: "low" }
    : { max_tokens: maxOutputTokens };
}
