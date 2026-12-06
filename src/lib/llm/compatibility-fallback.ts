import "server-only";

import { nonStreamingCompletion } from "./non-stream-completion";
import { streamCompletion } from "./stream-completion";
import {
  MODEL_STREAM_RECONNECT_RETRIES,
  ModelStreamInactivityError,
  getTransportFailureDetail,
  isRetryableModelError,
  sleep,
} from "./timeouts";
import type { CompletionResult, ConfiguredProfile, TransportHooks } from "./types";

export async function streamWithCompatibilityFallback(
  endpoint: URL,
  profile: ConfiguredProfile,
  messages: Array<Record<string, unknown>>,
  hooks: TransportHooks,
  tools: readonly unknown[],
  role: string,
  timeouts?: { firstEventTimeoutMs: number; idleTimeoutMs: number },
  maxOutputTokens?: number,
): Promise<CompletionResult> {
  let compatibilityReason = "";
  for (let attempt = 0; attempt <= MODEL_STREAM_RECONNECT_RETRIES; attempt += 1) {
    try {
      return await streamCompletion(
        endpoint,
        profile,
        messages,
        hooks,
        tools,
        timeouts,
        maxOutputTokens,
      );
    } catch (error) {
      const baseMessage = error instanceof Error ? error.message : String(error);
      const transportDetail = getTransportFailureDetail(error);
      const message = transportDetail
        ? `${baseMessage}（网络原因：${transportDetail}）`
        : baseMessage;
      const streamUnsupported =
        /stream.{0,40}(?:unsupported|not supported|not allowed|invalid)|(?:不支持|未支持|无效).{0,20}stream/i.test(
          message,
        );
      // A protocol fallback is appropriate only when streaming is unsupported.
      // Exhausted network retries must not trigger an unannounced seventh request.
      if (streamUnsupported) {
        compatibilityReason = message;
        break;
      }
      const inactivity = error instanceof ModelStreamInactivityError;
      if (!inactivity && !isRetryableModelError(error)) throw error;
      if (attempt === MODEL_STREAM_RECONNECT_RETRIES) {
        const detail = inactivity
          ? `在 ${Math.round(error.timeoutMs / 1000)} 秒内没有收到${error.stage === "first-event" ? "首个" : "后续"}响应片段`
          : message;
        throw new Error(
          `模型 ${profile.model}（${endpoint.origin}${endpoint.pathname}，Agent：${role}）${detail}；自动重连 ${MODEL_STREAM_RECONNECT_RETRIES} 次后仍失败。已停止重连，请检查连接后手动继续。`,
        );
      }
      hooks.onResetText?.();
      hooks.onReconnect?.({
        attempt: attempt + 1,
        maxAttempts: MODEL_STREAM_RECONNECT_RETRIES,
        reason: inactivity
          ? error.stage === "first-event"
            ? "等待首个流式响应超时"
            : "流式响应中断超时"
          : message.slice(0, 240),
      });
      await sleep(Math.min(4_000, 800 * (attempt + 1)));
    }
  }

  if (!compatibilityReason) throw new Error("流式请求未完成。");
  hooks.onResetText?.();
  try {
    return await nonStreamingCompletion(
      endpoint,
      profile,
      messages,
      hooks,
      tools,
      role,
      maxOutputTokens,
    );
  } catch (error) {
    const fallbackBaseMessage = error instanceof Error ? error.message : String(error);
    const transportDetail = getTransportFailureDetail(error);
    const fallbackError = transportDetail
      ? `${fallbackBaseMessage}（网络原因：${transportDetail}）`
      : fallbackBaseMessage;
    throw new Error(
      `模型 ${profile.model}（${endpoint.origin}${endpoint.pathname}，Agent：${role}）流式请求失败（${compatibilityReason}），普通 JSON 兼容请求也失败：${fallbackError}`,
    );
  }
}
