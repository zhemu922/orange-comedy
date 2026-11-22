import "server-only";

import { randomUUID } from "node:crypto";
import {
  claimQueuedJob,
  getJob,
  listQueuedJobs,
  recoverInterruptedJobs,
  setJobProgress,
  touchJobLease,
} from "@/lib/database";
import type { JobRecord } from "@/lib/types";
import { recordErrorLog } from "@/lib/error-logs";
import { resumeCreativePipeline, runCreativePipeline } from "@/lib/pipeline";
import { runQueuedMediaJob } from "@/lib/media-jobs";

type QueueGlobal = typeof globalThis & {
  __orangeComedyQueue?: {
    workerId: string;
    running: boolean;
    wakeTimer?: ReturnType<typeof setTimeout>;
    recoveryTimer?: ReturnType<typeof setInterval>;
  };
};

const queueGlobal = globalThis as QueueGlobal;
const worker = queueGlobal.__orangeComedyQueue ?? {
  workerId: randomUUID(),
  running: false,
};
queueGlobal.__orangeComedyQueue = worker;

async function execute(job: JobRecord) {
  try {
    if (job.kind === "creative") {
      const resumeFromJobId =
        typeof job.payload?.resumeFromJobId === "string" ? job.payload.resumeFromJobId : "";
      if (resumeFromJobId) await resumeCreativePipeline(job.projectId, job.id, resumeFromJobId);
      else await runCreativePipeline(job.projectId, job.id);
      return;
    }
    if (["video_render", "character_image", "shot_image"].includes(job.kind)) {
      await runQueuedMediaJob(job);
      return;
    }
    throw new Error(`不支持的持久化任务类型：${job.kind}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "后台任务执行失败";
    recordErrorLog({ module: "后台任务", action: job.kind, error: message });
    const current = getJob(job.id);
    if (current && current.status !== "failed") {
      setJobProgress(job.id, {
        status: "failed",
        stage: "failed",
        progress: 100,
        message,
        error: message,
        toolName: "queue.execute_job",
      });
    }
  }
}

async function drain() {
  if (worker.running) return;
  worker.running = true;
  try {
    while (true) {
      const candidate = listQueuedJobs(1)[0];
      if (!candidate) return;
      const claimed = claimQueuedJob(candidate.id, worker.workerId);
      if (!claimed) continue;
      const heartbeat = setInterval(() => touchJobLease(claimed.id, worker.workerId), 15_000);
      heartbeat.unref?.();
      try {
        await execute(claimed);
      } finally {
        clearInterval(heartbeat);
      }
    }
  } finally {
    worker.running = false;
    if (listQueuedJobs(1).length) wakePersistentTaskQueue();
  }
}

export function wakePersistentTaskQueue() {
  if (worker.wakeTimer) clearTimeout(worker.wakeTimer);
  worker.wakeTimer = setTimeout(() => {
    worker.wakeTimer = undefined;
    void drain();
  }, 0);
  worker.wakeTimer.unref?.();
}

export function startPersistentTaskQueue() {
  if (!worker.running) {
    recoverInterruptedJobs(worker.workerId);
    wakePersistentTaskQueue();
  }
  if (!worker.recoveryTimer) {
    worker.recoveryTimer = setInterval(() => {
      recoverInterruptedJobs(worker.workerId);
      wakePersistentTaskQueue();
    }, 30_000);
    worker.recoveryTimer.unref?.();
  }
}
