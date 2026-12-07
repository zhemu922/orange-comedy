export type TokenUsageReport = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export function emptyTokenUsage(): TokenUsageReport {
  return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
}

export function addTokenUsage(
  base: TokenUsageReport,
  next: TokenUsageReport | null | undefined,
): TokenUsageReport {
  if (!next) return base;
  return {
    promptTokens: base.promptTokens + Math.max(0, next.promptTokens),
    completionTokens: base.completionTokens + Math.max(0, next.completionTokens),
    totalTokens: base.totalTokens + Math.max(0, next.totalTokens),
  };
}

export function parseTokenUsage(value: unknown): TokenUsageReport | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const prompt = Number(row.prompt_tokens ?? row.input_tokens ?? row.promptTokens ?? 0);
  const completion = Number(
    row.completion_tokens ?? row.output_tokens ?? row.completionTokens ?? 0,
  );
  const total = Number(row.total_tokens ?? row.totalTokens ?? prompt + completion);
  if (![prompt, completion, total].every((item) => Number.isFinite(item))) return null;
  if (prompt <= 0 && completion <= 0 && total <= 0) return null;
  return {
    promptTokens: Math.max(0, Math.round(prompt)),
    completionTokens: Math.max(0, Math.round(completion)),
    totalTokens: Math.max(0, Math.round(total || prompt + completion)),
  };
}
