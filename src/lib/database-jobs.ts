import "server-only";

import { randomUUID } from "node:crypto";
import type { JobEvent, JobProgressSnapshot, JobRecord } from "./types";
import { parseJson } from "./database-mappers";
import { db } from "./database-connection";

export function mapJob(row: Record<string, unknown>): JobRecord {
  const payload = parseJson<Record<string, unknown>>(row.payload_json as string | null);
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind),
    status: row.status as JobRecord["status"],
    stage: String(row.stage),
    progress: Number(row.progress),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    payload,
    workerId: row.worker_id ? String(row.worker_id) : null,
    events: db
      .prepare(
        "SELECT id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at FROM job_events WHERE job_id = ? ORDER BY created_at, rowid",
      )
      .all(String(row.id))
      .map((event) => {
        const item = event as Record<string, unknown>;
        return {
          id: String(item.id),
          jobId: String(item.job_id),
          stage: String(item.stage),
          status: String(item.status),
          progress: Number(item.progress),
          message: String(item.message),
          agentName: item.agent_name ? String(item.agent_name) : null,
          skillId: item.skill_id ? String(item.skill_id) : null,
          toolName: item.tool_name ? String(item.tool_name) : null,
          provider: item.provider ? String(item.provider) : null,
          detail: item.detail ? String(item.detail) : null,
          createdAt: String(item.created_at),
        } satisfies JobEvent;
      }),
  };
}

export function createJob(
  projectId: string,
  kind: string,
  payload?: Record<string, unknown>,
): JobRecord {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO jobs (id, project_id, kind, status, stage, progress, payload_json, created_at, updated_at)
    VALUES (?, ?, ?, 'queued', 'queued', 0, ?, ?, ?)`,
  ).run(id, projectId, kind, payload ? JSON.stringify(payload) : null, now, now);
  return getJob(id)!;
}

export function getOrCreateActiveJob(
  projectId: string,
  kind: string,
  payload?: Record<string, unknown>,
): { job: JobRecord; created: boolean } {
  const getOrCreate = db.transaction(() => {
    const active = db
      .prepare(
        "SELECT * FROM jobs WHERE project_id = ? AND kind = ? AND status IN ('queued', 'running') ORDER BY created_at DESC LIMIT 1",
      )
      .get(projectId, kind) as Record<string, unknown> | undefined;
    if (active) return { job: mapJob(active), created: false };
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO jobs (id, project_id, kind, status, stage, progress, payload_json, created_at, updated_at) VALUES (?, ?, ?, 'queued', 'queued', 0, ?, ?, ?)",
    ).run(id, projectId, kind, payload ? JSON.stringify(payload) : null, now, now);
    return { job: getJob(id)!, created: true };
  });
  return getOrCreate.immediate();
}

export function setJobProgress(
  id: string,
  input: {
    status: JobRecord["status"];
    stage: string;
    progress: number;
    message: string;
    error?: string | null;
    agentName?: string;
    skillId?: string;
    toolName?: string;
    provider?: string;
    detail?: string;
  },
): void {
  const now = new Date().toISOString();
  db.prepare(
    "UPDATE jobs SET status = ?, stage = ?, progress = ?, error = ?, updated_at = ?, worker_id = CASE WHEN ? IN ('completed','failed') THEN NULL ELSE worker_id END WHERE id = ?",
  ).run(input.status, input.stage, input.progress, input.error ?? null, now, input.status, id);
  db.prepare(
    "INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    randomUUID(),
    id,
    input.stage,
    input.status,
    input.progress,
    input.message,
    input.agentName ?? null,
    input.skillId ?? null,
    input.toolName ?? null,
    input.provider ?? null,
    input.detail ?? null,
    now,
  );
}

export function listQueuedJobs(limit = 8): JobRecord[] {
  return (
    db
      .prepare("SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at, rowid LIMIT ?")
      .all(Math.max(1, Math.min(32, limit))) as Array<Record<string, unknown>>
  ).map(mapJob);
}

export function claimQueuedJob(id: string, workerId: string): JobRecord | null {
  const claim = db.transaction(() => {
    const result = db
      .prepare(
        "UPDATE jobs SET status = 'running', worker_id = ?, updated_at = ? WHERE id = ? AND status = 'queued'",
      )
      .run(workerId, new Date().toISOString(), id);
    if (!result.changes) return null;
    const job = getJob(id);
    if (job)
      setJobProgress(id, {
        status: "running",
        stage: job.stage,
        progress: job.progress,
        message: job.stage === "queued" ? "工作进程已接管排队任务" : "工作进程已恢复排队任务",
        toolName: "sqlite.claim_persisted_job",
        provider: "SQLite 持久化任务队列",
      });
    return getJob(id);
  });
  return claim.immediate();
}

export function recoverInterruptedJobs(workerId: string): number {
  const recover = db.transaction(() => {
    const rows = db
      .prepare(
        "SELECT id, project_id, progress FROM jobs WHERE status = 'running' AND (worker_id IS NULL OR worker_id != ?) AND updated_at < ?",
      )
      .all(workerId, new Date(Date.now() - 120_000).toISOString()) as Array<{
      id: string;
      project_id: string;
      progress: number;
    }>;
    if (!rows.length) return 0;
    const now = new Date().toISOString();
    const message =
      "服务进程重启时任务执行被中断；已保存的内容与素材均保留，可继续生成或安全重试。";
    const update = db.prepare(
      "UPDATE jobs SET status = 'failed', stage = 'interrupted', error = ?, updated_at = ?, worker_id = NULL WHERE id = ? AND status = 'running'",
    );
    const event = db.prepare(
      "INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at) VALUES (?, ?, 'interrupted', 'failed', ?, ?, 'OrangeComedy 工作流', NULL, 'job.process_recovery', NULL, ?, ?)",
    );
    for (const row of rows) {
      update.run(message, now, row.id);
      event.run(
        randomUUID(),
        row.id,
        row.progress,
        message,
        "任务在跨进程执行期间中断；不会自动重复提交可能计费的模型请求。",
        now,
      );
      db.prepare(
        "UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'generating'",
      ).run(now, row.project_id);
    }
    return rows.length;
  });
  return recover.immediate();
}

export function touchJobLease(id: string, workerId: string): void {
  db.prepare(
    "UPDATE jobs SET worker_id = ?, updated_at = ? WHERE id = ? AND status = 'running'",
  ).run(workerId, new Date().toISOString(), id);
}

export function getJob(id: string): JobRecord | null {
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapJob(row) : null;
}

export function getJobProgressSnapshot(id: string): JobProgressSnapshot | null {
  const row = db
    .prepare(
      "SELECT id, project_id, kind, status, stage, progress, error, created_at, updated_at FROM jobs WHERE id = ?",
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const eventRow = db
    .prepare(
      "SELECT id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at FROM job_events WHERE job_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
    .get(id) as Record<string, unknown> | undefined;
  const latestEvent = eventRow
    ? ({
        id: String(eventRow.id),
        jobId: String(eventRow.job_id),
        stage: String(eventRow.stage),
        status: String(eventRow.status),
        progress: Number(eventRow.progress),
        message: String(eventRow.message),
        agentName: eventRow.agent_name ? String(eventRow.agent_name) : null,
        skillId: eventRow.skill_id ? String(eventRow.skill_id) : null,
        toolName: eventRow.tool_name ? String(eventRow.tool_name) : null,
        provider: eventRow.provider ? String(eventRow.provider) : null,
        detail: eventRow.detail ? String(eventRow.detail) : null,
        createdAt: String(eventRow.created_at),
      } satisfies JobEvent)
    : null;
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    kind: String(row.kind),
    status: row.status as JobRecord["status"],
    stage: String(row.stage),
    progress: Number(row.progress),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    latestEvent,
  };
}

export function getJobHeartbeat(
  id: string,
): { kind: string; status: JobRecord["status"]; updatedAt: string } | null {
  const row = db.prepare("SELECT kind, status, updated_at FROM jobs WHERE id = ?").get(id) as
    | { kind: string; status: JobRecord["status"]; updated_at: string }
    | undefined;
  return row ? { kind: row.kind, status: row.status, updatedAt: row.updated_at } : null;
}

export function reconcileStaleCreativeJob(id: string, idleLimitMs = 120_000): JobRecord | null {
  const current = getJob(id);
  if (
    !current ||
    current.kind !== "creative" ||
    current.status !== "running" ||
    Date.now() - Date.parse(current.updatedAt) <= idleLimitMs
  )
    return current;
  const reconcile = db.transaction(() => {
    const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const job = mapJob(row);
    if (job.kind !== "creative" || job.status !== "running") return job;
    const lastUpdate = Date.parse(job.updatedAt);
    if (!Number.isFinite(lastUpdate) || Date.now() - lastUpdate <= idleLimitMs) return job;

    const now = new Date().toISOString();
    const message = "创作任务长时间没有进度更新；已经保存的内容仍保留，可以重新运行未完成创作。";
    db.prepare(
      "UPDATE jobs SET status = 'failed', stage = 'interrupted', error = ?, updated_at = ?, worker_id = NULL WHERE id = ? AND status = 'running'",
    ).run(message, now, id);
    db.prepare(
      "UPDATE projects SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'generating'",
    ).run(now, job.projectId);
    db.prepare(
      "INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      randomUUID(),
      id,
      "interrupted",
      "failed",
      job.progress,
      message,
      "OrangeComedy 工作流",
      null,
      "job.heartbeat",
      null,
      "任务状态超过两分钟没有更新；局部生成结果仍保留在项目中。",
      now,
    );
    return getJob(id);
  });
  return reconcile.immediate();
}

export function listProjectJobs(projectId: string): JobRecord[] {
  return (
    db
      .prepare("SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC")
      .all(projectId) as Array<Record<string, unknown>>
  ).map(mapJob);
}
