export type CreativeToolResult = {
  toolName: "web_search" | "fetch_webpage" | "search_trending_content";
  label: string;
  detail: string;
  content: string;
};
export type CreativeToolProgressEvent = {
  id: string;
  name: string;
  action: "started" | "completed" | "failed";
  detail: string;
};
export type CreativeToolProgress = (event: CreativeToolProgressEvent) => void;

export async function trackToolCall<T>(
  progress: CreativeToolProgress | undefined,
  id: string,
  name: string,
  startDetail: string,
  run: () => Promise<T>,
  completedDetail: (result: T) => string,
): Promise<T> {
  progress?.({ id, name, action: "started", detail: startDetail });
  try {
    const result = await run();
    progress?.({ id, name, action: "completed", detail: completedDetail(result) });
    return result;
  } catch (error) {
    progress?.({
      id,
      name,
      action: "failed",
      detail: error instanceof Error ? error.message : "工具执行失败。",
    });
    throw error;
  }
}
