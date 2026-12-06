import "server-only";

import { existsSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { ProjectBundle, ProjectRecord, ReviewReport, StoryBible } from "./types";
import { clampEpisodeDuration } from "./production-limits";
import { mapCharacter, mapEpisode, mapProject, mapShot } from "./database-mappers";
import { db, safeMediaPath } from "./database-connection";
import { mapJob } from "./database-jobs";
import { ensureProjectChatHistory, seedProjectChatFromSessions } from "./database-sessions";

export function listProjects(includeDeleted = false): ProjectRecord[] {
  purgeExpiredTrash();
  const condition = includeDeleted ? "deleted_at IS NOT NULL" : "deleted_at IS NULL";
  return db
    .prepare(`SELECT * FROM projects WHERE ${condition} ORDER BY updated_at DESC`)
    .all()
    .map((row) => mapProject(row as Record<string, unknown>));
}

export function getProject(id: string, includeDeleted = false): ProjectBundle | null {
  const row = db
    .prepare("SELECT * FROM projects WHERE id = ? AND (? = 1 OR deleted_at IS NULL)")
    .get(id, includeDeleted ? 1 : 0) as Record<string, unknown> | undefined;
  if (!row) return null;
  const project = mapProject(row);
  const episodes = db
    .prepare("SELECT * FROM episodes WHERE project_id = ? ORDER BY number")
    .all(id)
    .map((item) => mapEpisode(item as Record<string, unknown>));
  const characters = db
    .prepare("SELECT * FROM characters WHERE project_id = ? ORDER BY rowid")
    .all(id)
    .map((item) => mapCharacter(item as Record<string, unknown>));
  const shots = db
    .prepare(
      "SELECT shots.* FROM shots JOIN episodes ON episodes.id = shots.episode_id WHERE shots.project_id = ? ORDER BY episodes.number, shots.number",
    )
    .all(id)
    .map((item) => mapShot(item as Record<string, unknown>));
  const jobs = db
    .prepare("SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC, rowid DESC")
    .all(id)
    .map((item) => mapJob(item as Record<string, unknown>));
  const chatMessages = ensureProjectChatHistory(id);
  return { ...project, episodes, characters, shots, jobs, chatMessages };
}

type NewProjectInput = {
  title: string;
  direction: string;
  genre: string;
  tone: string;
  visualStyle: string;
  aspectRatio: string;
  episodeCount: number;
  targetDuration: number;
  generationMode: "ai" | "demo";
};

function insertQueuedCreativeJob(projectId: string, now: string): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO jobs (id, project_id, kind, status, stage, progress, payload_json, created_at, updated_at) VALUES (?, ?, 'creative', 'queued', 'queued', 0, '{"workflow":"guided"}', ?, ?)`,
  ).run(id, projectId, now, now);
  db.prepare(
    "INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, tool_name, provider, created_at) VALUES (?, ?, 'queued', 'queued', 0, '创作任务已持久化并等待工作进程接管', 'OrangeComedy 工作流', 'sqlite.enqueue_creative_job', 'SQLite 持久化任务队列', ?)",
  ).run(randomUUID(), id, now);
  return id;
}

export function createProject(input: NewProjectInput): ProjectRecord {
  return createProjectWithCreativeJob(input).project;
}

export function createProjectWithCreativeJob(input: NewProjectInput): {
  project: ProjectRecord;
  jobId: string;
} {
  const create = db.transaction(() => {
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO projects (id, title, direction, genre, tone, visual_style, aspect_ratio,
      episode_count, target_duration, status, generation_mode, created_at, updated_at)
      VALUES (@id, @title, @direction, @genre, @tone, @visualStyle, @aspectRatio,
      @episodeCount, @targetDuration, 'generating', @generationMode, @now, @now)`,
    ).run({
      id,
      ...input,
      targetDuration: clampEpisodeDuration(input.targetDuration),
      now,
    });
    const jobId = insertQueuedCreativeJob(id, now);
    return { project: getProject(id)!, jobId };
  });
  return create.immediate();
}

export function createProjectFromCreationSession(
  sessionId: string,
  input: {
    title: string;
    direction: string;
    genre: string;
    tone: string;
    visualStyle: string;
    aspectRatio: string;
    episodeCount: number;
    targetDuration: number;
    generationMode: "ai" | "demo";
  },
): { project: ProjectRecord; created: boolean; jobId: string } {
  const normalizedInput = { ...input, targetDuration: clampEpisodeDuration(input.targetDuration) };
  const create = db.transaction(() => {
    const session = db
      .prepare("SELECT status, project_id, creative_brief_json FROM creation_sessions WHERE id = ?")
      .get(sessionId) as
      | { status: string; project_id: string | null; creative_brief_json: string | null }
      | undefined;
    if (session?.status === "created" && session.project_id) {
      const existing = getProject(session.project_id);
      if (existing) {
        const active = db
          .prepare(
            "SELECT id FROM jobs WHERE project_id = ? AND kind = 'creative' AND status IN ('queued','running') ORDER BY created_at DESC, rowid DESC LIMIT 1",
          )
          .get(session.project_id) as { id: string } | undefined;
        const latest =
          active ??
          (db
            .prepare(
              "SELECT id FROM jobs WHERE project_id = ? AND kind = 'creative' ORDER BY created_at DESC, rowid DESC LIMIT 1",
            )
            .get(session.project_id) as { id: string } | undefined);
        return { project: existing, created: false, jobId: latest?.id ?? "" };
      }
    }
    const id = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO projects (id, title, direction, genre, tone, visual_style, aspect_ratio,
      episode_count, target_duration, creative_brief_json, status, generation_mode, created_at, updated_at)
      VALUES (@id, @title, @direction, @genre, @tone, @visualStyle, @aspectRatio,
      @episodeCount, @targetDuration, @creativeBrief, 'generating', @generationMode, @now, @now)`,
    ).run({ id, ...normalizedInput, creativeBrief: session?.creative_brief_json ?? null, now });
    const jobId = insertQueuedCreativeJob(id, now);
    db.prepare(
      "UPDATE creation_sessions SET current_draft_json = ?, status = 'created', project_id = ?, updated_at = ? WHERE id = ?",
    ).run(JSON.stringify(normalizedInput), id, now, sessionId);
    // Keep one continuous project dialogue: creation transcript becomes the project chat history.
    seedProjectChatFromSessions(id, sessionId);
    return { project: getProject(id)!, created: true, jobId };
  });
  return create.immediate();
}

export function updateProject(
  id: string,
  patch: Partial<
    Pick<
      ProjectRecord,
      "title" | "status" | "generationMode" | "finalVideoPath" | "targetDuration" | "creativeBrief"
    >
  > & {
    storyBible?: StoryBible | null;
    review?: ReviewReport | null;
    deletedAt?: string | null;
  },
): void {
  const sets: string[] = ["updated_at = @now"];
  const params: Record<string, unknown> = { id, now: new Date().toISOString() };
  for (const [key, value] of Object.entries(patch)) {
    if (key === "storyBible") {
      sets.push("story_bible_json = @storyBible");
      params.storyBible = value ? JSON.stringify(value) : null;
    } else if (key === "review") {
      sets.push("review_json = @review");
      params.review = value ? JSON.stringify(value) : null;
    } else if (key === "title") {
      sets.push("title = @title");
      params.title = value;
    } else if (key === "status") {
      sets.push("status = @status");
      params.status = value;
    } else if (key === "generationMode") {
      sets.push("generation_mode = @generationMode");
      params.generationMode = value;
    } else if (key === "finalVideoPath") {
      sets.push("final_video_path = @finalVideoPath");
      params.finalVideoPath = value;
    } else if (key === "targetDuration") {
      sets.push("target_duration = @targetDuration");
      params.targetDuration = clampEpisodeDuration(Number(value));
    } else if (key === "creativeBrief") {
      sets.push("creative_brief_json = @creativeBrief");
      params.creativeBrief = value ? JSON.stringify(value) : null;
    } else if (key === "deletedAt") {
      sets.push("deleted_at = @deletedAt");
      params.deletedAt = value;
    }
  }
  db.prepare(`UPDATE projects SET ${sets.join(", ")} WHERE id = @id`).run(params);
}

export function moveProjectToTrash(id: string): boolean {
  const activeJob = db
    .prepare("SELECT 1 FROM jobs WHERE project_id = ? AND status IN ('queued','running') LIMIT 1")
    .get(id);
  if (activeJob) throw new Error("项目仍有任务运行中，请等待任务结束后再移入回收站。");
  const result = db
    .prepare(
      "UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL",
    )
    .run(new Date().toISOString(), new Date().toISOString(), id);
  return result.changes > 0;
}

export function restoreProjectFromTrash(id: string): boolean {
  const current = db
    .prepare("SELECT deleted_at FROM projects WHERE id = ? AND deleted_at IS NOT NULL")
    .get(id) as { deleted_at: string } | undefined;
  if (!current) return false;
  if (new Date(current.deleted_at).getTime() <= Date.now() - TRASH_RETENTION_MS) {
    deleteProjectPermanently(id, true);
    return false;
  }
  const result = db
    .prepare(
      "UPDATE projects SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL",
    )
    .run(new Date().toISOString(), id);
  return result.changes > 0;
}

const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function projectMediaPaths(id: string): string[] {
  const rows = [
    ...db
      .prepare("SELECT image_path AS path, NULL AS video_path FROM characters WHERE project_id = ?")
      .all(id),
    ...db.prepare("SELECT image_path AS path, video_path FROM shots WHERE project_id = ?").all(id),
    ...db
      .prepare("SELECT final_video_path AS path, NULL AS video_path FROM projects WHERE id = ?")
      .all(id),
  ] as Array<{ path?: unknown; video_path?: unknown }>;
  return rows
    .flatMap((row) => [row.path, row.video_path])
    .filter((value): value is string => typeof value === "string" && value.length > 0);
}

/** Permanently removes a trashed project and its generated media. */
export function deleteProjectPermanently(id: string, expired = false): boolean {
  const project = db.prepare("SELECT id, deleted_at FROM projects WHERE id = ?").get(id) as
    | { id: string; deleted_at: string | null }
    | undefined;
  if (!project || !project.deleted_at) return false;
  const activeJob = db
    .prepare("SELECT 1 FROM jobs WHERE project_id = ? AND status IN ('queued','running') LIMIT 1")
    .get(id);
  if (activeJob && !expired) throw new Error("项目仍有任务运行中，暂时无法永久删除。");
  const paths = projectMediaPaths(id);
  db.prepare("DELETE FROM projects WHERE id = ? AND deleted_at IS NOT NULL").run(id);
  for (const relativePath of paths) {
    if (!relativePath.startsWith("generated/")) continue;
    try {
      const absolutePath = safeMediaPath(relativePath);
      if (existsSync(absolutePath)) unlinkSync(absolutePath);
    } catch {
      // A missing or already-cleaned media file must not prevent database deletion.
    }
  }
  return true;
}

/** Cleans projects whose trash retention window has elapsed. Safe to call per request. */
export function purgeExpiredTrash(now = Date.now()): number {
  const threshold = new Date(now - TRASH_RETENTION_MS).toISOString();
  const expired = db
    .prepare("SELECT id FROM projects WHERE deleted_at IS NOT NULL AND deleted_at <= ?")
    .all(threshold) as Array<{ id: string }>;
  let count = 0;
  for (const project of expired) {
    try {
      if (deleteProjectPermanently(project.id, true)) count += 1;
    } catch {
      /* keep it for the next cleanup pass */
    }
  }
  return count;
}
