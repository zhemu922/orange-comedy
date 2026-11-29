import "server-only";

import { setJobProgress } from "@/lib/database";

export function recordTool(
  jobId: string,
  stage: string,
  progress: number,
  toolName: string,
  message: string,
  detail: string,
) {
  setJobProgress(jobId, {
    status: "running",
    stage,
    progress,
    message,
    agentName: "OrangeComedy 工作流",
    toolName,
    provider: "SQLite 本地项目库",
    detail,
  });
}
