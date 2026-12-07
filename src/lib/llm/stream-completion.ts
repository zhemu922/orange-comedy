import "server-only";

import { JsonFieldTextDecoder } from "./json-field-decoder";
import { createStreamActivityDeadline } from "./timeouts";
import {
  modelGenerationLimits,
  type CompletionResult,
  type CompletionToolCall,
  type ConfiguredProfile,
  type TransportHooks,
} from "./types";
import { parseTokenUsage, type TokenUsageReport } from "./usage";

export async function streamCompletion(
  endpoint: URL,
  profile: ConfiguredProfile,
  messages: Array<Record<string, unknown>>,
  hooks: TransportHooks,
  tools: readonly unknown[],
  timeouts?: { firstEventTimeoutMs: number; idleTimeoutMs: number },
  maxOutputTokens?: number,
): Promise<CompletionResult> {
  const deadline = createStreamActivityDeadline(timeouts);
  const markActivity = () => {
    deadline.activity();
    hooks.onActivity?.();
  };
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        [profile.authHeader || "Authorization"]:
          `${profile.authPrefix ?? "Bearer "}${profile.apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream, application/json",
      },
      body: JSON.stringify({
        model: profile.model,
        temperature: 0.7,
        stream: true,
        stream_options: { include_usage: true },
        messages,
        ...modelGenerationLimits(profile.model, maxOutputTokens),
        ...(tools.length ? { tools, tool_choice: "auto" } : {}),
      }),
      signal: deadline.signal,
    });
    const readBodyText = async () => {
      if (!response.body) return "";
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let body = "";
      while (true) {
        const { value, done } = await reader.read();
        if (value?.byteLength) {
          markActivity();
          body += decoder.decode(value, { stream: !done });
        }
        if (done) break;
      }
      return body;
    };
    if (!response.ok) {
      const detail = (await readBodyText()).replace(profile.apiKey, "[redacted]").slice(0, 500);
      const suffix =
        response.status === 451
          ? "；上游或中间代理因地区、账号或合规策略拒绝了请求，请检查服务商可用区域、API 网关策略和代理出口。"
          : "";
      throw new Error(
        `模型服务返回 ${response.status}（${endpoint.origin}${endpoint.pathname}，模型：${profile.model}）: ${detail || response.statusText}${suffix}`,
      );
    }
    const contentType = response.headers.get("content-type") ?? "";
    const toolCalls = new Map<number, CompletionToolCall>();
    let content = "";
    let terminalSeen = false;
    let usage: TokenUsageReport | null = null;
    const textDecoder = new JsonFieldTextDecoder();
    const consume = (chunk: Record<string, unknown>) => {
      const parsedUsage = parseTokenUsage(chunk.usage);
      if (parsedUsage) usage = parsedUsage;
      const choice = (chunk.choices as Array<Record<string, unknown>> | undefined)?.[0];
      if (choice?.finish_reason) terminalSeen = true;
      const delta = choice?.delta as Record<string, unknown> | undefined;
      const text = typeof delta?.content === "string" ? delta.content : "";
      if (text) {
        content += text;
        hooks.onChunk?.(text, content.length);
        const userVisibleText = textDecoder.append(text);
        if (userVisibleText) hooks.onText?.(userVisibleText);
      }
      const deltaCalls = delta?.tool_calls;
      if (Array.isArray(deltaCalls))
        for (const entry of deltaCalls) {
          if (!entry || typeof entry !== "object") continue;
          const item = entry as Record<string, unknown>;
          const index = Number.isInteger(item.index) ? Number(item.index) : toolCalls.size;
          const fn =
            item.function && typeof item.function === "object"
              ? (item.function as Record<string, unknown>)
              : {};
          const prior = toolCalls.get(index) ?? {
            id: "",
            type: "function" as const,
            function: { name: "", arguments: "" },
          };
          if (typeof item.id === "string") prior.id += item.id;
          if (typeof fn.name === "string") prior.function.name += fn.name;
          if (typeof fn.arguments === "string") prior.function.arguments += fn.arguments;
          toolCalls.set(index, prior);
        }
      const message =
        choice?.message && typeof choice.message === "object"
          ? (choice.message as Record<string, unknown>)
          : undefined;
      if (message) {
        if (typeof message.content === "string") {
          content += message.content;
          hooks.onChunk?.(message.content, content.length);
          const userVisibleText = textDecoder.append(message.content);
          if (userVisibleText) hooks.onText?.(userVisibleText);
        }
        if (Array.isArray(message.tool_calls))
          for (const [index, entry] of message.tool_calls.entries()) {
            if (!entry || typeof entry !== "object") continue;
            const item = entry as Record<string, unknown>;
            const fn =
              item.function && typeof item.function === "object"
                ? (item.function as Record<string, unknown>)
                : {};
            toolCalls.set(index, {
              id: String(item.id ?? `call_${index}`),
              type: "function",
              function: { name: String(fn.name ?? ""), arguments: String(fn.arguments ?? "{}") },
            });
          }
      }
    };

    if (!response.body) throw new Error("模型服务没有返回响应体。请检查中转站是否支持该对话接口。");
    if (!/text\/event-stream/i.test(contentType)) {
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(await readBodyText()) as Record<string, unknown>;
      } catch {
        throw new Error(
          `模型服务未返回 SSE 流或有效 JSON（Content-Type: ${contentType || "未知"}）。`,
        );
      }
      consume(payload);
      return {
        content,
        toolCalls: [...toolCalls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call),
        usage,
      };
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;
    while (!finished) {
      const { value, done } = await reader.read();
      if (value?.byteLength) markActivity();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = frame
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (data === "[DONE]") finished = true;
        else if (data) {
          try {
            consume(JSON.parse(data) as Record<string, unknown>);
          } catch (error) {
            if (error instanceof SyntaxError) throw new Error("模型流返回了无效 SSE JSON。");
            throw error;
          }
        }
        boundary = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
    if (buffer.trim()) {
      const data = buffer
        .split("\n")
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trimStart())
        .join("\n");
      if (data && data !== "[DONE]") consume(JSON.parse(data) as Record<string, unknown>);
    }
    if (!finished && !terminalSeen)
      throw new Error(
        "模型 SSE 流提前结束，没有收到结束标记或完成事件；请检查上游或中转站的流式支持。",
      );
    return {
      content,
      toolCalls: [...toolCalls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call),
      usage,
    };
  } catch (error) {
    throw deadline.timeoutError() ?? error;
  } finally {
    deadline.stop();
  }
}
