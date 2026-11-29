import "server-only";

import { setJobProgress, updateProject } from "@/lib/database";
import { recordErrorLog } from "@/lib/error-logs";

export async function runRenderJob(
  projectId: string,
  jobId: string,
  renderer: (
    onProgress: (message: string, toolName?: string, provider?: string) => void,
  ) => Promise<void>,
  providerName = "视频引擎",
): Promise<void> {
  try {
    setJobProgress(jobId, {
      status: "running",
      stage: "rendering",
      progress: 2,
      message: `开始处理 ${providerName} 视频任务`,
      provider: providerName,
    });
    await renderer((message, toolName, provider = providerName) =>
      setJobProgress(jobId, {
        status: "running",
        stage: "rendering",
        progress: 50,
        message,
        toolName,
        provider,
      }),
    );
    updateProject(projectId, { status: "ready" });
    setJobProgress(jobId, {
      status: "completed",
      stage: "completed",
      progress: 100,
      message: "视频生成任务完成，已生成的片段保存在本地",
      toolName: "local.persist_video_result",
      provider: providerName,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "渲染失败";
    recordErrorLog({ module: "视频生成", action: "render-job", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, {
      status: "failed",
      stage: "failed",
      progress: 100,
      message,
      error: message,
    });
  }
}
