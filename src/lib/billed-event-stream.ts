import "server-only";

import { createEventStream, type ServerSentEventEmitter } from "./sse";
import { estimateTokenAmountCents, runWithTokenUsageContext } from "./token-usage";

export function createBilledEventStream(
  billing: {
    userId?: string | null;
    projectId?: string | null;
    jobId?: string | null;
    note?: string | null;
  },
  run: (emit: ServerSentEventEmitter) => Promise<void>,
  fallbackError = "请求处理失败。",
) {
  return createEventStream(async (emit) => {
    const { usage } = await runWithTokenUsageContext(
      {
        userId: billing.userId ?? null,
        projectId: billing.projectId ?? null,
        jobId: billing.jobId ?? null,
        note: billing.note ?? null,
        autoRecord: true,
      },
      () => run(emit),
    );
    if (usage.totalTokens > 0) {
      emit("usage", {
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        totalTokens: usage.totalTokens,
        amountCents: estimateTokenAmountCents(usage.totalTokens),
      });
    }
  }, fallbackError);
}
