import type { ChatProcessStep, CreativeChatStreamEvent } from "@/components/chat/chat-types";
import { parseApiError } from "@/components/client-api";

export async function streamApi<T>(
  url: string,
  init: RequestInit,
  onEvent: (event: CreativeChatStreamEvent) => void,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...init.headers },
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw parseApiError(response, result);
  }
  if (!response.body) throw new Error("服务器没有建立 SSE 数据流。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;
  let ended = false;
  function consumeFrame(frame: string) {
    let type = "message";
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const payload = JSON.parse(data.join("\n")) as Record<string, unknown>;
    const event = { type, ...payload } as CreativeChatStreamEvent;
    onEvent(event);
    if (type === "result") result = payload.result as T;
    if (type === "error")
      throw new Error(typeof payload.error === "string" ? payload.error : "AI 对话失败。");
    if (type === "done") ended = true;
  }
  try {
    while (!ended) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let split = buffer.indexOf("\n\n");
      while (split !== -1) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        consumeFrame(frame);
        split = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
    if (buffer.trim()) consumeFrame(buffer);
  } finally {
    if (!ended) await reader.cancel().catch(() => undefined);
  }
  if (!ended || result === undefined) throw new Error("SSE 连接意外结束，没有收到完整回复。");
  return result;
}

export function mergeChatProcess(
  current: ChatProcessStep[],
  event: CreativeChatStreamEvent,
): ChatProcessStep[] {
  if (event.type === "usage") {
    const total = Number(event.totalTokens ?? 0);
    if (!Number.isFinite(total) || total <= 0) return current;
    const prompt = Number(event.promptTokens ?? 0);
    const completion = Number(event.completionTokens ?? 0);
    const amount =
      typeof event.amountCents === "number"
        ? `约 ¥${(event.amountCents / 100).toFixed(2)}`
        : "金额待核算";
    const next: ChatProcessStep = {
      id: "token-usage",
      title: "Token 消耗",
      detail: `合计 ${total.toLocaleString("zh-CN")}（提示 ${prompt.toLocaleString("zh-CN")} / 补全 ${completion.toLocaleString("zh-CN")}），${amount}`,
      status: "completed",
      toolName: "usage.tokens",
    };
    const index = current.findIndex((step) => step.id === next.id);
    return index < 0
      ? [...current, next]
      : current.map((step, itemIndex) => (itemIndex === index ? next : step));
  }
  if (event.type === "tool" && event.id && event.name) {
    const labels: Record<string, string> = {
      web_search: "联网搜索",
      search_trending_content: "搜索热门选题",
      fetch_webpage: "读取网页",
      fetchBaiduRealtimeHotList: "读取百度实时榜",
      create_project: "创建项目并启动创作",
    };
    const status =
      event.action === "completed" ? "completed" : event.action === "failed" ? "failed" : "running";
    const next: ChatProcessStep = {
      id: event.id,
      title: labels[event.name] ?? event.name,
      detail: event.detail ?? "正在执行工具。",
      status,
      toolName: event.name,
    };
    const index = current.findIndex((step) => step.id === next.id);
    return index < 0
      ? [...current, next]
      : current.map((step, itemIndex) => (itemIndex === index ? next : step));
  }
  if (event.type !== "step" || !event.id || !event.title) return current;
  const next: ChatProcessStep = {
    id: event.id,
    title: event.title,
    detail: event.detail ?? "",
    status: event.status ?? "running",
    toolName: event.toolName,
  };
  const index = current.findIndex((step) => step.id === next.id);
  if (index < 0) return [...current, next];
  return current.map((step, itemIndex) => (itemIndex === index ? next : step));
}

export function updateChatProcess(
  ref: { current: ChatProcessStep[] },
  setSteps: (steps: ChatProcessStep[]) => void,
  event: CreativeChatStreamEvent,
) {
  const next = mergeChatProcess(ref.current, event);
  ref.current = next;
  setSteps(next);
}
