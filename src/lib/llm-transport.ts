import "server-only";

import type { ModelProfile } from "./types";

type ConfiguredProfile = ModelProfile & { apiKey: string };
type TransportHooks = {
  onText?: (text: string) => void;
  onChunk?: (text: string, totalChars: number) => void;
  onActivity?: () => void;
  onResetText?: () => void;
  onReconnect?: (event: { attempt: number; maxAttempts: number; reason: string }) => void;
};

function modelGenerationLimits(model: string, maxOutputTokens?: number) {
  if (!maxOutputTokens) return {};
  return /^gpt-5/i.test(model)
    ? { max_completion_tokens: maxOutputTokens, reasoning_effort: "low" }
    : { max_tokens: maxOutputTokens };
}

const MODEL_REQUEST_TIMEOUT_MS = 300_000;
// Leave a small margin below the relay's 120s proxy read window.
const MODEL_STREAM_FIRST_EVENT_TIMEOUT_MS = 115_000;
const MODEL_STREAM_IDLE_TIMEOUT_MS = 115_000;
const MODEL_STREAM_RECONNECT_RETRIES = 5;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class ModelStreamInactivityError extends Error {
  constructor(
    readonly stage: "first-event" | "idle",
    readonly timeoutMs: number,
  ) {
    super(
      stage === "first-event"
        ? `模型流在 ${timeoutMs}ms 内没有收到首个响应事件。`
        : `模型流 ${timeoutMs}ms 内没有新响应事件。`,
    );
    this.name = "ModelStreamInactivityError";
  }
}

function createStreamActivityDeadline(timeouts?: {
  firstEventTimeoutMs: number;
  idleTimeoutMs: number;
}) {
  const controller = new AbortController();
  let timeoutError: ModelStreamInactivityError | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (stage: "first-event" | "idle", timeoutMs: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timeoutError = new ModelStreamInactivityError(stage, timeoutMs);
      controller.abort(timeoutError);
    }, timeoutMs);
    timer.unref?.();
  };
  arm("first-event", timeouts?.firstEventTimeoutMs ?? MODEL_STREAM_FIRST_EVENT_TIMEOUT_MS);
  return {
    signal: controller.signal,
    activity: () => {
      if (!controller.signal.aborted)
        arm("idle", timeouts?.idleTimeoutMs ?? MODEL_STREAM_IDLE_TIMEOUT_MS);
    },
    timeoutError: () => timeoutError,
    stop: () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
    },
  };
}

function isRetryableModelError(error: unknown): boolean {
  if (error instanceof ModelStreamInactivityError) return false;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /模型服务返回\s+(?:429|502|503|504|524)\b|operation was aborted due to timeout|请求超时|fetch failed|SSE 流提前结束|stream reset|socket hang up|premature close|terminated/i.test(
    message,
  );
}

function getTransportFailureDetail(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth += 1) {
    const item = current as {
      cause?: unknown;
      code?: unknown;
      syscall?: unknown;
      hostname?: unknown;
      address?: unknown;
      port?: unknown;
    };
    if (typeof item.code === "string" && /^[A-Z0-9_]{2,40}$/.test(item.code)) {
      const details = [item.code];
      if (typeof item.syscall === "string" && /^[a-z_]{2,40}$/i.test(item.syscall))
        details.push(item.syscall);
      const host = typeof item.hostname === "string" ? item.hostname : item.address;
      if (typeof host === "string" && /^[a-z0-9.:%_-]{1,120}$/i.test(host)) details.push(host);
      if (typeof item.port === "number" && Number.isInteger(item.port))
        details.push(`port ${item.port}`);
      return details.join(" · ");
    }
    current = item.cause;
  }
  return "";
}

export type CompletionToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};
export type CompletionResult = { content: string; toolCalls: CompletionToolCall[] };

class JsonFieldTextDecoder {
  private source = "";
  private index = 0;
  private fieldStart = -1;
  private complete = false;
  append(chunk: string) {
    this.source += chunk;
    if (this.complete) return "";
    if (this.fieldStart < 0) {
      const match = /\"reply\"\s*:\s*\"/.exec(this.source);
      if (!match) return "";
      this.fieldStart = match.index + match[0].length;
      this.index = this.fieldStart;
    }
    let output = "";
    while (this.index < this.source.length) {
      const character = this.source[this.index++];
      if (character === '"') {
        this.complete = true;
        break;
      }
      if (character !== "\\") {
        output += character;
        continue;
      }
      if (this.index >= this.source.length) {
        this.index--;
        break;
      }
      const escape = this.source[this.index++];
      const escaped: Record<string, string> = {
        '"': '"',
        "\\": "\\",
        "/": "/",
        b: "\b",
        f: "\f",
        n: "\n",
        r: "\r",
        t: "\t",
      };
      if (escape === "u") {
        if (this.source.length - this.index < 4) {
          this.index -= 2;
          break;
        }
        const hex = this.source.slice(this.index, this.index + 4);
        if (!/^[\da-f]{4}$/i.test(hex)) {
          output += "u";
          continue;
        }
        output += String.fromCharCode(parseInt(hex, 16));
        this.index += 4;
      } else output += escaped[escape] ?? escape;
    }
    return output;
  }
  reset() {
    this.source = "";
    this.index = 0;
    this.fieldStart = -1;
    this.complete = false;
  }
}

async function streamCompletion(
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
    const textDecoder = new JsonFieldTextDecoder();
    const consume = (chunk: Record<string, unknown>) => {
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
    };
  } catch (error) {
    throw deadline.timeoutError() ?? error;
  } finally {
    deadline.stop();
  }
}

async function nonStreamingCompletion(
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
  let payload: { choices?: Array<{ message?: { content?: unknown; tool_calls?: unknown } }> };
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
  return { content, toolCalls };
}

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
