import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";
import { getRate, recordCostLedger } from "./database-team";
import { addTokenUsage, emptyTokenUsage, type TokenUsageReport } from "./llm/usage";

export type TokenUsage = TokenUsageReport;
export {
  addTokenUsage,
  emptyTokenUsage,
  parseTokenUsage,
  type TokenUsageReport,
} from "./llm/usage";

export type TokenUsageContext = {
  userId: string | null;
  projectId: string | null;
  jobId: string | null;
  provider: string | null;
  model: string | null;
  note: string | null;
  usage: TokenUsage;
  autoRecord: boolean;
};

const storage = new AsyncLocalStorage<TokenUsageContext>();

export function getTokenUsageContext(): TokenUsageContext | undefined {
  return storage.getStore();
}

export function accumulateTokenUsage(usage: TokenUsage | null | undefined): void {
  const ctx = storage.getStore();
  if (!ctx || !usage) return;
  ctx.usage = addTokenUsage(ctx.usage, usage);
}

export function estimateTokenAmountCents(totalTokens: number): number {
  const rate = getRate("text");
  if (!rate || totalTokens <= 0) return 0;
  if (rate.unit === "1k_tokens") {
    return Math.max(0, Math.round((totalTokens / 1000) * rate.unitCostCents));
  }
  if (rate.unit === "token") {
    return Math.max(0, Math.round(totalTokens * rate.unitCostCents));
  }
  return Math.max(0, Math.round((totalTokens / 1000) * rate.unitCostCents));
}

export function recordCurrentTokenUsage(overrides: Partial<TokenUsageContext> = {}) {
  const ctx = storage.getStore();
  if (!ctx) return null;
  const userId = overrides.userId ?? ctx.userId;
  const usage = overrides.usage ?? ctx.usage;
  if (!userId || usage.totalTokens <= 0) return null;

  const rate = getRate("text");
  const amountCents = estimateTokenAmountCents(usage.totalTokens);
  const quantity =
    rate?.unit === "token" ? usage.totalTokens : Number((usage.totalTokens / 1000).toFixed(4));
  const unit = rate?.unit ?? "1k_tokens";
  const unitCostCents = rate?.unitCostCents ?? 0;
  const note =
    overrides.note ??
    ctx.note ??
    `真实 token：提示 ${usage.promptTokens} + 补全 ${usage.completionTokens} = ${usage.totalTokens}`;

  return recordCostLedger({
    userId,
    projectId: overrides.projectId ?? ctx.projectId,
    jobId: overrides.jobId ?? ctx.jobId,
    category: "text",
    provider: overrides.provider ?? ctx.provider,
    model: overrides.model ?? ctx.model,
    quantity,
    unit,
    unitCostCents,
    amountCents,
    note,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    totalTokens: usage.totalTokens,
  });
}

export async function runWithTokenUsageContext<T>(
  input: {
    userId?: string | null;
    projectId?: string | null;
    jobId?: string | null;
    provider?: string | null;
    model?: string | null;
    note?: string | null;
    autoRecord?: boolean;
  },
  run: () => Promise<T>,
): Promise<{ result: T; usage: TokenUsage }> {
  const ctx: TokenUsageContext = {
    userId: input.userId ?? null,
    projectId: input.projectId ?? null,
    jobId: input.jobId ?? null,
    provider: input.provider ?? null,
    model: input.model ?? null,
    note: input.note ?? null,
    usage: emptyTokenUsage(),
    autoRecord: input.autoRecord !== false,
  };
  const result = await storage.run(ctx, run);
  if (ctx.autoRecord) recordCurrentTokenUsage();
  return { result, usage: { ...ctx.usage } };
}
