import "server-only";

export const MODEL_REQUEST_TIMEOUT_MS = 300_000;
// Leave a small margin below the relay's 120s proxy read window.
export const MODEL_STREAM_FIRST_EVENT_TIMEOUT_MS = 115_000;
export const MODEL_STREAM_IDLE_TIMEOUT_MS = 115_000;
export const MODEL_STREAM_RECONNECT_RETRIES = 5;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ModelStreamInactivityError extends Error {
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

export function createStreamActivityDeadline(timeouts?: {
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

export function isRetryableModelError(error: unknown): boolean {
  if (error instanceof ModelStreamInactivityError) return false;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /模型服务返回\s+(?:429|502|503|504|524)\b|operation was aborted due to timeout|请求超时|fetch failed|SSE 流提前结束|stream reset|socket hang up|premature close|terminated/i.test(
    message,
  );
}

export function getTransportFailureDetail(error: unknown): string {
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
