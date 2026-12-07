import "server-only";
import { getOrCreateActiveJob, setJobProgress } from "./database";
import type { CreativeStopAfter } from "./creative-workflow";
export { runCreativePipeline } from "@/server/pipeline/creative-run";
export { getCreativeResumeStage, resumeCreativePipeline } from "@/server/pipeline/creative-resume";
export { runRenderJob } from "@/server/pipeline/render-job";
export { sleep } from "./async-utils";

export function enqueueCreativePipeline(
  projectId: string,
  options: {
    resumeFromJobId?: string;
    stopAfter?: CreativeStopAfter;
    billedUserId?: string;
  } = {},
): string {
  const { job, created } = getOrCreateActiveJob(projectId, "creative", {
    workflow: "guided",
    ...options,
  });
  if (created) {
    setJobProgress(job.id, {
      status: "queued",
      stage: "queued",
      progress: 0,
      message: "任务已进入创作队列",
    });
  }
  void import("./task-queue")
    .then(({ wakePersistentTaskQueue }) => wakePersistentTaskQueue())
    .catch(() => undefined);
  return job.id;
}
