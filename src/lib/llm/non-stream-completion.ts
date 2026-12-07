import "server-only";

import { JsonFieldTextDecoder } from "./json-field-decoder";
import { MODEL_REQUEST_TIMEOUT_MS } from "./timeouts";
import {
  modelGenerationLimits,
  type CompletionResult,
  type CompletionToolCall,
  type ConfiguredProfile,
  type TransportHooks,
} from "./types";
import { parseTokenUsage } from "./usage";

export async function nonStreamingCompletion(
  endpoint: URL,
  profile: ConfiguredProfile,
  messages: Array<Record<string, unknown>>,
  hooks: TransportHooks,
  tools: readonly unknown[],
  role: string,
  maxOutputTokens?: number,
): Promise<CompletionResult> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      [profile.authHeader || "Authorization"]:
        `${profile.authPrefix ?? "Bearer "}${profile.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model: profile.model,
      temperature: 0.7,
      stream: false,
      messages,
      ...modelGenerationLimits(profile.model, maxOutputTokens),
      ...(tools.length ? { tools, tool_choice: "auto" } : {}),
    }),
    signal: AbortSignal.timeout(MODEL_REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = (await response.text()).replace(profile.apiKey, "[redacted]").slice(0, 500);
    const suffix =
      response.status === 451
        ? "；上游或中间代理因地区、账号或合规策略拒绝了请求，请检查服务商可用区域、API 网关策略和代理出口。"
        : "";
    throw new Error(
      `模型服务返回 ${response.status}（${endpoint.origin}${endpoint.pathname}，Agent：${role}，模型：${profile.model}）: ${detail || response.statusText}${suffix}`,
    );
  }

  const raw = await response.text();
  let payload: {
    choices?: Array<{ message?: { content?: unknown; tool_calls?: unknown } }>;
    usage?: unknown;
  };
  try {
    payload = JSON.parse(raw) as typeof payload;
  } catch {
    const detail = raw
      .replace(profile.apiKey, "[redacted]")
      .replace(/[\r\n\t]+/g, " ")
      .slice(0, 240);
    throw new Error(
      `模型服务返回 HTTP ${response.status}，但兼容请求的响应不是有效 JSON（${endpoint.origin}${endpoint.pathname}，Agent：${role}，模型：${profile.model}）：${detail || "响应为空"}`,
    );
  }

  const message = payload.choices?.[0]?.message;
  const content = typeof message?.content === "string" ? message.content : "";
  const rawCalls = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
  const toolCalls = rawCalls.flatMap((entry, index): CompletionToolCall[] => {
    if (!entry || typeof entry !== "object") return [];
    const call = entry as Record<string, unknown>;
    const fn =
      call.function && typeof call.function === "object"
        ? (call.function as Record<string, unknown>)
        : {};
    if (typeof fn.name !== "string" || !fn.name) return [];
    const args =
      typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {});
    return [
      {
        id: typeof call.id === "string" ? call.id : `call_${index}`,
        type: "function",
        function: { name: fn.name, arguments: args },
      },
    ];
  });
  if (!content.trim() && !toolCalls.length)
    throw new Error(
      `模型服务返回了有效 JSON，但没有内容或工具调用（Agent：${role}，模型：${profile.model}）。`,
    );
  if (content) {
    hooks.onChunk?.(content, content.length);
    const visibleText = new JsonFieldTextDecoder().append(content);
    if (visibleText) hooks.onText?.(visibleText);
  }
  hooks.onActivity?.();
  return { content, toolCalls, usage: parseTokenUsage(payload.usage) };
}
