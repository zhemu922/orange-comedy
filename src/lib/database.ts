import "server-only";

import Database from "better-sqlite3";
import { existsSync, mkdirSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type {
  CharacterRecord,
  AssetRevisionRecord,
  AssetRevisionType,
  EpisodeRecord,
  JobEvent,
  JobRecord,
  ProjectBundle,
  ProjectChatRecord,
  ProjectRecord,
  ReviewReport,
  ShotRecord,
  StoryBible,
} from "./types";

const dataDir = resolve(process.env.ORANGECOMEDY_DATA_DIR ?? join(process.cwd(), "data"));
mkdirSync(dataDir, { recursive: true });
mkdirSync(join(dataDir, "generated"), { recursive: true });

type DbGlobal = typeof globalThis & { __orangeComedyDb?: Database.Database };
const globalDb = globalThis as DbGlobal;

export const db = globalDb.__orangeComedyDb ?? new Database(join(dataDir, "orange-comedy.sqlite"));
globalDb.__orangeComedyDb = db;
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    direction TEXT NOT NULL,
    genre TEXT NOT NULL DEFAULT '',
    tone TEXT NOT NULL DEFAULT '',
    visual_style TEXT NOT NULL DEFAULT '',
    aspect_ratio TEXT NOT NULL DEFAULT '9:16',
    episode_count INTEGER NOT NULL DEFAULT 3,
    target_duration INTEGER NOT NULL DEFAULT 90,
    status TEXT NOT NULL DEFAULT 'draft',
    generation_mode TEXT NOT NULL DEFAULT 'demo',
    final_video_path TEXT,
    story_bible_json TEXT,
    review_json TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS episodes (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    title TEXT NOT NULL,
    hook TEXT NOT NULL DEFAULT '',
    outline TEXT NOT NULL DEFAULT '',
    foreshadowing TEXT NOT NULL DEFAULT '',
    cliffhanger TEXT NOT NULL DEFAULT '',
    script TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    UNIQUE(project_id, number)
  );
  CREATE TABLE IF NOT EXISTS project_chat_messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    text TEXT NOT NULL,
    metadata_json TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '',
    age TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    personality TEXT NOT NULL DEFAULT '',
    motivation TEXT NOT NULL DEFAULT '',
    visual_description TEXT NOT NULL DEFAULT '',
    turnaround_prompt TEXT NOT NULL DEFAULT '',
    voice TEXT NOT NULL DEFAULT '',
    palette TEXT NOT NULL DEFAULT '',
    costume TEXT NOT NULL DEFAULT '',
    negative_prompt TEXT NOT NULL DEFAULT '',
    image_path TEXT
  );
  CREATE TABLE IF NOT EXISTS shots (
    id TEXT PRIMARY KEY,
    episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    scene_title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT '',
    composition TEXT NOT NULL DEFAULT '',
    camera TEXT NOT NULL DEFAULT '',
    dialogue TEXT NOT NULL DEFAULT '',
    sound TEXT NOT NULL DEFAULT '',
    image_prompt TEXT NOT NULL DEFAULT '',
    video_prompt TEXT NOT NULL DEFAULT '',
    duration INTEGER NOT NULL DEFAULT 5,
    image_path TEXT,
    video_path TEXT,
    status TEXT NOT NULL DEFAULT 'prompt_ready',
    UNIQUE(episode_id, number)
  );
  CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    stage TEXT NOT NULL DEFAULT 'queued',
    progress INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS job_events (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    stage TEXT NOT NULL,
    status TEXT NOT NULL,
    progress INTEGER NOT NULL,
    message TEXT NOT NULL,
    agent_name TEXT,
    skill_id TEXT,
    tool_name TEXT,
    provider TEXT,
    detail TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS custom_skills (
    id TEXT PRIMARY KEY,
    stage_id TEXT NOT NULL,
    name TEXT NOT NULL,
    agent TEXT NOT NULL,
    description TEXT NOT NULL,
    instructions TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS error_logs (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    module TEXT NOT NULL,
    action TEXT NOT NULL,
    status_code INTEGER,
    message TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS asset_revisions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('episode','character','shot')),
    asset_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_episodes_project ON episodes(project_id, number);
  CREATE INDEX IF NOT EXISTS idx_characters_project ON characters(project_id);
  CREATE INDEX IF NOT EXISTS idx_shots_episode ON shots(episode_id, number);
  CREATE INDEX IF NOT EXISTS idx_jobs_project ON jobs(project_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_events_job ON job_events(job_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_project_chat_messages ON project_chat_messages(project_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_custom_skills_stage ON custom_skills(stage_id, active);
  CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_asset_revisions_asset ON asset_revisions(project_id, asset_type, asset_id, created_at DESC);
`);

const projectColumns = db.pragma("table_info(projects)") as Array<{ name: string }>;
if (!projectColumns.some((column) => column.name === "final_video_path")) {
  db.exec("ALTER TABLE projects ADD COLUMN final_video_path TEXT");
}
if (!projectColumns.some((column) => column.name === "deleted_at")) db.exec("ALTER TABLE projects ADD COLUMN deleted_at TEXT");

const episodeColumns = db.pragma("table_info(episodes)") as Array<{ name: string }>;
if (!episodeColumns.some((column) => column.name === "foreshadowing")) db.exec("ALTER TABLE episodes ADD COLUMN foreshadowing TEXT NOT NULL DEFAULT ''");

type TrashCleanupGlobal = typeof globalThis & { __orangeComedyTrashCleanup?: ReturnType<typeof setInterval> };
const trashCleanupGlobal = globalThis as TrashCleanupGlobal;
if (!trashCleanupGlobal.__orangeComedyTrashCleanup) {
  const timer = setInterval(() => purgeExpiredTrash(), 15 * 60 * 1000);
  timer.unref?.();
  trashCleanupGlobal.__orangeComedyTrashCleanup = timer;
}

const eventColumns = db.pragma("table_info(job_events)") as Array<{ name: string }>;
for (const column of ["agent_name", "skill_id", "tool_name", "provider", "detail"]) {
  if (!eventColumns.some((item) => item.name === column)) db.exec(`ALTER TABLE job_events ADD COLUMN ${column} TEXT`);
}

function parseJson<T>(value: string | null | undefined): T | null {
  if (!value) return null;
  try { return JSON.parse(value) as T; } catch { return null; }
}

function mapProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row.id), title: String(row.title), direction: String(row.direction),
    genre: String(row.genre ?? ""), tone: String(row.tone ?? ""), visualStyle: String(row.visual_style ?? ""),
    aspectRatio: String(row.aspect_ratio ?? "9:16"), episodeCount: Number(row.episode_count ?? 1),
    targetDuration: Number(row.target_duration ?? 90), status: row.status as ProjectRecord["status"],
    generationMode: row.generation_mode as ProjectRecord["generationMode"],
    finalVideoPath: row.final_video_path ? String(row.final_video_path) : null,
    storyBible: parseJson<StoryBible>(row.story_bible_json as string | null),
    review: parseJson<ReviewReport>(row.review_json as string | null),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
    createdAt: String(row.created_at), updatedAt: String(row.updated_at),
  };
}

function mapEpisode(row: Record<string, unknown>): EpisodeRecord {
  return {
    id: String(row.id), projectId: String(row.project_id), number: Number(row.number), title: String(row.title),
    hook: String(row.hook ?? ""), outline: String(row.outline ?? ""), foreshadowing: String(row.foreshadowing ?? ""), cliffhanger: String(row.cliffhanger ?? ""),
    script: String(row.script ?? ""), status: String(row.status ?? "draft"),
  };
}

function mapCharacter(row: Record<string, unknown>): CharacterRecord {
  return {
    id: String(row.id), projectId: String(row.project_id), name: String(row.name), role: String(row.role ?? ""),
    age: String(row.age ?? ""), description: String(row.description ?? ""), personality: String(row.personality ?? ""),
    motivation: String(row.motivation ?? ""), visualDescription: String(row.visual_description ?? ""),
    turnaroundPrompt: String(row.turnaround_prompt ?? ""), voice: String(row.voice ?? ""), palette: String(row.palette ?? ""),
    costume: String(row.costume ?? ""), negativePrompt: String(row.negative_prompt ?? ""),
    imagePath: row.image_path ? String(row.image_path) : null,
  };
}

function mapShot(row: Record<string, unknown>): ShotRecord {
  return {
    id: String(row.id), episodeId: String(row.episode_id), projectId: String(row.project_id), number: Number(row.number),
    sceneTitle: String(row.scene_title ?? ""), description: String(row.description ?? ""), action: String(row.action ?? ""),
    composition: String(row.composition ?? ""), camera: String(row.camera ?? ""), dialogue: String(row.dialogue ?? ""),
    sound: String(row.sound ?? ""), imagePrompt: String(row.image_prompt ?? ""), videoPrompt: String(row.video_prompt ?? ""),
    duration: Number(row.duration ?? 5), imagePath: row.image_path ? String(row.image_path) : null,
    videoPath: row.video_path ? String(row.video_path) : null, status: String(row.status ?? "prompt_ready"),
  };
}

function mapJob(row: Record<string, unknown>): JobRecord {
  return {
    id: String(row.id), projectId: String(row.project_id), kind: String(row.kind), status: row.status as JobRecord["status"],
    stage: String(row.stage), progress: Number(row.progress), error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    events: db.prepare("SELECT id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at FROM job_events WHERE job_id = ? ORDER BY created_at, rowid")
      .all(String(row.id)).map((event) => {
        const item = event as Record<string, unknown>;
        return { id: String(item.id), jobId: String(item.job_id), stage: String(item.stage), status: String(item.status),
          progress: Number(item.progress), message: String(item.message), agentName: item.agent_name ? String(item.agent_name) : null,
          skillId: item.skill_id ? String(item.skill_id) : null, toolName: item.tool_name ? String(item.tool_name) : null,
          provider: item.provider ? String(item.provider) : null, detail: item.detail ? String(item.detail) : null,
          createdAt: String(item.created_at) } satisfies JobEvent;
      }),
  };
}

export function listProjects(includeDeleted = false): ProjectRecord[] {
  purgeExpiredTrash();
  const condition = includeDeleted ? "deleted_at IS NOT NULL" : "deleted_at IS NULL";
  return db.prepare(`SELECT * FROM projects WHERE ${condition} ORDER BY updated_at DESC`).all().map((row) => mapProject(row as Record<string, unknown>));
}

export function getProject(id: string, includeDeleted = false): ProjectBundle | null {
  const row = db.prepare("SELECT * FROM projects WHERE id = ? AND (? = 1 OR deleted_at IS NULL)").get(id, includeDeleted ? 1 : 0) as Record<string, unknown> | undefined;
  if (!row) return null;
  const project = mapProject(row);
  const episodes = db.prepare("SELECT * FROM episodes WHERE project_id = ? ORDER BY number").all(id).map((item) => mapEpisode(item as Record<string, unknown>));
  const characters = db.prepare("SELECT * FROM characters WHERE project_id = ? ORDER BY rowid").all(id).map((item) => mapCharacter(item as Record<string, unknown>));
  const shots = db.prepare("SELECT shots.* FROM shots JOIN episodes ON episodes.id = shots.episode_id WHERE shots.project_id = ? ORDER BY episodes.number, shots.number").all(id).map((item) => mapShot(item as Record<string, unknown>));
  const jobs = db.prepare("SELECT * FROM jobs WHERE project_id = ? ORDER BY created_at DESC").all(id).map((item) => mapJob(item as Record<string, unknown>));
  const chatMessages = listProjectChatMessages(id);
  return { ...project, episodes, characters, shots, jobs, chatMessages };
}

export function listProjectChatMessages(projectId: string): ProjectChatRecord[] {
  return db.prepare("SELECT role, text, metadata_json, created_at FROM project_chat_messages WHERE project_id = ? ORDER BY created_at, rowid")
    .all(projectId).map((row) => {
      const item = row as Record<string, unknown>;
      return {
        role: item.role === "assistant" ? "assistant" : "user",
        text: String(item.text ?? ""),
        metadata: parseJson<Record<string, unknown>>(item.metadata_json as string | null),
        createdAt: String(item.created_at),
      };
    });
}

export function appendProjectChatMessage(projectId: string, message: Pick<ProjectChatRecord, "role" | "text" | "metadata">): void {
  db.prepare("INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(randomUUID(), projectId, message.role, message.text, message.metadata ? JSON.stringify(message.metadata) : null, new Date().toISOString());
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), projectId);
}

export function replaceProjectChatMessages(projectId: string, messages: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">>): void {
  const replace = db.transaction(() => {
    db.prepare("DELETE FROM project_chat_messages WHERE project_id = ?").run(projectId);
    const insert = db.prepare("INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)");
    for (const message of messages) {
      insert.run(randomUUID(), projectId, message.role, message.text, message.metadata ? JSON.stringify(message.metadata) : null, new Date().toISOString());
    }
    db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), projectId);
  });
  replace();
}

export function createProject(input: {
  title: string; direction: string; genre: string; tone: string; visualStyle: string;
  aspectRatio: string; episodeCount: number; targetDuration: number; generationMode: "ai" | "demo";
}): ProjectRecord {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO projects (id, title, direction, genre, tone, visual_style, aspect_ratio,
    episode_count, target_duration, status, generation_mode, created_at, updated_at)
    VALUES (@id, @title, @direction, @genre, @tone, @visualStyle, @aspectRatio,
    @episodeCount, @targetDuration, 'generating', @generationMode, @now, @now)`).run({
      id, ...input, now,
    });
  return getProject(id)!;
}

export function updateProject(id: string, patch: Partial<Pick<ProjectRecord, "title" | "status" | "generationMode" | "finalVideoPath">> & {
  storyBible?: StoryBible | null; review?: ReviewReport | null; deletedAt?: string | null;
}): void {
  const sets: string[] = ["updated_at = @now"];
  const params: Record<string, unknown> = { id, now: new Date().toISOString() };
  for (const [key, value] of Object.entries(patch)) {
    if (key === "storyBible") { sets.push("story_bible_json = @storyBible"); params.storyBible = value ? JSON.stringify(value) : null; }
    else if (key === "review") { sets.push("review_json = @review"); params.review = value ? JSON.stringify(value) : null; }
    else if (key === "title") { sets.push("title = @title"); params.title = value; }
    else if (key === "status") { sets.push("status = @status"); params.status = value; }
    else if (key === "generationMode") { sets.push("generation_mode = @generationMode"); params.generationMode = value; }
    else if (key === "finalVideoPath") { sets.push("final_video_path = @finalVideoPath"); params.finalVideoPath = value; }
    else if (key === "deletedAt") { sets.push("deleted_at = @deletedAt"); params.deletedAt = value; }
  }
  db.prepare(`UPDATE projects SET ${sets.join(", ")} WHERE id = @id`).run(params);
}

export function moveProjectToTrash(id: string): boolean {
  const activeJob = db.prepare("SELECT 1 FROM jobs WHERE project_id = ? AND status IN ('queued','running') LIMIT 1").get(id);
  if (activeJob) throw new Error("项目仍有任务运行中，请等待任务结束后再移入回收站。");
  const result = db.prepare("UPDATE projects SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL")
    .run(new Date().toISOString(), new Date().toISOString(), id);
  return result.changes > 0;
}

export function restoreProjectFromTrash(id: string): boolean {
  const current = db.prepare("SELECT deleted_at FROM projects WHERE id = ? AND deleted_at IS NOT NULL").get(id) as { deleted_at: string } | undefined;
  if (!current) return false;
  if (new Date(current.deleted_at).getTime() <= Date.now() - TRASH_RETENTION_MS) {
    deleteProjectPermanently(id, true);
    return false;
  }
  const result = db.prepare("UPDATE projects SET deleted_at = NULL, updated_at = ? WHERE id = ? AND deleted_at IS NOT NULL")
    .run(new Date().toISOString(), id);
  return result.changes > 0;
}

const TRASH_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function projectMediaPaths(id: string): string[] {
  const rows = [
    ...db.prepare("SELECT image_path AS path, NULL AS video_path FROM characters WHERE project_id = ?").all(id),
    ...db.prepare("SELECT image_path AS path, video_path FROM shots WHERE project_id = ?").all(id),
    ...db.prepare("SELECT final_video_path AS path, NULL AS video_path FROM projects WHERE id = ?").all(id),
  ] as Array<{ path?: unknown; video_path?: unknown }>;
  return rows.flatMap((row) => [row.path, row.video_path])
    .filter((value): value is string => typeof value === "string" && value.length > 0);
}

/** Permanently removes a trashed project and its generated media. */
export function deleteProjectPermanently(id: string, expired = false): boolean {
  const project = db.prepare("SELECT id, deleted_at FROM projects WHERE id = ?").get(id) as { id: string; deleted_at: string | null } | undefined;
  if (!project || !project.deleted_at) return false;
  const activeJob = db.prepare("SELECT 1 FROM jobs WHERE project_id = ? AND status IN ('queued','running') LIMIT 1").get(id);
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
  const expired = db.prepare("SELECT id FROM projects WHERE deleted_at IS NOT NULL AND deleted_at <= ?").all(threshold) as Array<{ id: string }>;
  let count = 0;
  for (const project of expired) {
    try { if (deleteProjectPermanently(project.id, true)) count += 1; } catch { /* keep it for the next cleanup pass */ }
  }
  return count;
}

export function replaceEpisodes(projectId: string, episodes: Array<Omit<EpisodeRecord, "id" | "projectId" | "status">>): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM shots WHERE project_id = ?").run(projectId);
    db.prepare("DELETE FROM episodes WHERE project_id = ?").run(projectId);
    const insert = db.prepare(`INSERT INTO episodes (id, project_id, number, title, hook, outline, foreshadowing, cliffhanger, script, status)
      VALUES (@id, @projectId, @number, @title, @hook, @outline, @foreshadowing, @cliffhanger, @script, 'ready')`);
    for (const episode of episodes) insert.run({ id: randomUUID(), projectId, ...episode, foreshadowing: episode.foreshadowing ?? "" });
  });
  tx();
}

export function replaceCharacters(projectId: string, characters: Array<Omit<CharacterRecord, "id" | "projectId" | "imagePath">>): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM characters WHERE project_id = ?").run(projectId);
    const insert = db.prepare(`INSERT INTO characters (id, project_id, name, role, age, description, personality, motivation,
      visual_description, turnaround_prompt, voice, palette, costume, negative_prompt)
      VALUES (@id, @projectId, @name, @role, @age, @description, @personality, @motivation,
      @visualDescription, @turnaroundPrompt, @voice, @palette, @costume, @negativePrompt)`);
    for (const character of characters) insert.run({ id: randomUUID(), projectId, ...character });
  });
  tx();
}

export function replaceShots(projectId: string, shots: Array<Pick<ShotRecord, "number" | "sceneTitle" | "description" | "action" | "composition" | "camera" | "dialogue" | "sound" | "imagePrompt" | "videoPrompt" | "duration"> & { episodeNumber: number }>): void {
  const tx = db.transaction(() => {
    db.prepare("DELETE FROM shots WHERE project_id = ?").run(projectId);
    const episodes = db.prepare("SELECT id, number FROM episodes WHERE project_id = ?").all(projectId) as Array<{ id: string; number: number }>;
    const episodeIds = new Map(episodes.map((episode) => [episode.number, episode.id]));
    const insert = db.prepare(`INSERT INTO shots (id, episode_id, project_id, number, scene_title, description, action,
      composition, camera, dialogue, sound, image_prompt, video_prompt, duration, status)
      VALUES (@id, @episodeId, @projectId, @number, @sceneTitle, @description, @action, @composition, @camera,
      @dialogue, @sound, @imagePrompt, @videoPrompt, @duration, 'prompt_ready')`);
    for (const shot of shots) {
      const episodeId = episodeIds.get(shot.episodeNumber);
      if (!episodeId) continue;
      const { episodeNumber, ...fields } = shot;
      if (episodeNumber < 1) continue;
      insert.run({ id: randomUUID(), episodeId, projectId, ...fields });
    }
  });
  tx();
}

export function createJob(projectId: string, kind: string): JobRecord {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO jobs (id, project_id, kind, status, stage, progress, created_at, updated_at)
    VALUES (?, ?, ?, 'queued', 'queued', 0, ?, ?)`).run(id, projectId, kind, now, now);
  return getJob(id)!;
}

export function setJobProgress(id: string, input: { status: JobRecord["status"]; stage: string; progress: number; message: string; error?: string | null; agentName?: string; skillId?: string; toolName?: string; provider?: string; detail?: string }): void {
  const now = new Date().toISOString();
  db.prepare("UPDATE jobs SET status = ?, stage = ?, progress = ?, error = ?, updated_at = ? WHERE id = ?")
    .run(input.status, input.stage, input.progress, input.error ?? null, now, id);
  db.prepare("INSERT INTO job_events (id, job_id, stage, status, progress, message, agent_name, skill_id, tool_name, provider, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(randomUUID(), id, input.stage, input.status, input.progress, input.message, input.agentName ?? null, input.skillId ?? null, input.toolName ?? null, input.provider ?? null, input.detail ?? null, now);
}

export function updateEpisodeScript(id: string, script: string): void {
  const episode = db.prepare("SELECT * FROM episodes WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (episode && String(episode.script) !== script) recordAssetRevision(String(episode.project_id), "episode", id, {
    number: Number(episode.number), title: String(episode.title), hook: String(episode.hook), outline: String(episode.outline), foreshadowing: String(episode.foreshadowing ?? ""), cliffhanger: String(episode.cliffhanger), script: String(episode.script),
  }, "保存剧本前的版本");
  db.prepare("UPDATE episodes SET script = ? WHERE id = ?").run(script, id);
  if (episode) updateProject(String(episode.project_id), { review: null, finalVideoPath: null });
}

export function updateEpisode(id: string, patch: Partial<Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger" | "script">>): void {
  const episode = db.prepare("SELECT * FROM episodes WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!episode) return;
  const fields: Record<string, string> = { title: "title", hook: "hook", outline: "outline", foreshadowing: "foreshadowing", cliffhanger: "cliffhanger", script: "script" };
  const entries = Object.entries(patch).filter(([key, value]) => fields[key] && typeof value === "string");
  if (!entries.length) return;
  const changed = entries.some(([key, value]) => String(episode[fields[key]] ?? "") !== String(value));
  if (!changed) return;
  recordAssetRevision(String(episode.project_id), "episode", id, {
    number: Number(episode.number), title: String(episode.title), hook: String(episode.hook), outline: String(episode.outline), foreshadowing: String(episode.foreshadowing ?? ""), cliffhanger: String(episode.cliffhanger), script: String(episode.script),
  }, "保存分集内容前的版本");
  db.prepare(`UPDATE episodes SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`)
    .run(Object.fromEntries([...entries, ["id", id]]));
  updateProject(String(episode.project_id), { review: null, finalVideoPath: null });
}

export function updateCharacter(id: string, patch: Partial<Pick<CharacterRecord, "name" | "role" | "age" | "description" | "personality" | "motivation" | "visualDescription" | "turnaroundPrompt" | "voice" | "palette" | "costume" | "negativePrompt">>): void {
  const fields: Record<string, string> = {
    name: "name", role: "role", age: "age", description: "description", personality: "personality", motivation: "motivation",
    visualDescription: "visual_description", turnaroundPrompt: "turnaround_prompt", voice: "voice", palette: "palette", costume: "costume", negativePrompt: "negative_prompt",
  };
  const entries = Object.entries(patch).filter(([key, value]) => fields[key] && typeof value === "string");
  if (!entries.length) return;
  const character = db.prepare("SELECT * FROM characters WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (character) {
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, String(character[fields[key]] ?? "")]));
    if (entries.some(([key, value]) => String(character[fields[key]] ?? "") !== String(value))) recordAssetRevision(String(character.project_id), "character", id, before, "保存人物前的版本");
  }
  db.prepare(`UPDATE characters SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`)
    .run(Object.fromEntries([...entries, ["id", id]]));
  if (character) updateProject(String(character.project_id), { review: null, finalVideoPath: null });
}

export function updateShot(id: string, patch: Partial<Pick<ShotRecord, "sceneTitle" | "description" | "action" | "composition" | "camera" | "dialogue" | "sound" | "imagePrompt" | "videoPrompt" | "duration">>): void {
  const fields: Record<string, string> = {
    sceneTitle: "scene_title", description: "description", action: "action", composition: "composition", camera: "camera",
    dialogue: "dialogue", sound: "sound", imagePrompt: "image_prompt", videoPrompt: "video_prompt", duration: "duration",
  };
  const entries = Object.entries(patch).filter(([key, value]) => fields[key] && (typeof value === "string" || (key === "duration" && typeof value === "number")));
  if (!entries.length) return;
  const shot = db.prepare("SELECT * FROM shots WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (shot) {
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, key === "duration" ? Number(shot[fields[key]]) : String(shot[fields[key]] ?? "")]));
    if (entries.some(([key, value]) => String(shot[fields[key]] ?? "") !== String(value))) recordAssetRevision(String(shot.project_id), "shot", id, before, "保存分镜前的版本");
  }
  db.prepare(`UPDATE shots SET ${entries.map(([key]) => `${fields[key]} = @${key}`).join(", ")} WHERE id = @id`)
    .run(Object.fromEntries([...entries, ["id", id]]));
  if (shot) updateProject(String(shot.project_id), { review: null, finalVideoPath: null });
}

export function updateCharacterImage(id: string, imagePath: string): void {
  const character = db.prepare("SELECT project_id FROM characters WHERE id = ?").get(id) as { project_id: string } | undefined;
  db.prepare("UPDATE characters SET image_path = ? WHERE id = ?").run(imagePath, id);
  if (character) updateProject(character.project_id, { finalVideoPath: null });
}

export function updateShotMedia(id: string, kind: "image" | "video", mediaPath: string): void {
  const column = kind === "image" ? "image_path" : "video_path";
  const shot = db.prepare("SELECT project_id FROM shots WHERE id = ?").get(id) as { project_id: string } | undefined;
  db.prepare(`UPDATE shots SET ${column} = ? WHERE id = ?`).run(mediaPath, id);
  if (shot && kind === "video") updateProject(shot.project_id, { finalVideoPath: null });
}

export function getJob(id: string): JobRecord | null {
  const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  return row ? mapJob(row) : null;
}

export function recordAssetRevision(projectId: string, assetType: AssetRevisionType, assetId: string, payload: Record<string, unknown>, summary: string): string {
  const id = randomUUID();
  db.prepare("INSERT INTO asset_revisions (id, project_id, asset_type, asset_id, summary, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(id, projectId, assetType, assetId, summary.slice(0, 200), JSON.stringify(payload), new Date().toISOString());
  return id;
}

export function listAssetRevisions(projectId: string, assetType: AssetRevisionType, assetId: string): AssetRevisionRecord[] {
  return (db.prepare("SELECT * FROM asset_revisions WHERE project_id = ? AND asset_type = ? AND asset_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(projectId, assetType, assetId) as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id), projectId: String(row.project_id), assetType: row.asset_type as AssetRevisionType,
      assetId: String(row.asset_id), summary: String(row.summary),
      payload: JSON.parse(String(row.payload_json)) as Record<string, unknown>, createdAt: String(row.created_at),
    }));
}

export function restoreAssetRevision(projectId: string, revisionId: string): AssetRevisionRecord | null {
  const revision = db.prepare("SELECT * FROM asset_revisions WHERE id = ? AND project_id = ?").get(revisionId, projectId) as Record<string, unknown> | undefined;
  if (!revision) return null;
  const payload = JSON.parse(String(revision.payload_json)) as Record<string, unknown>;
  const assetId = String(revision.asset_id);
  const assetType = String(revision.asset_type) as AssetRevisionType;
  if (assetType === "episode") {
    if (!db.prepare("SELECT 1 FROM episodes WHERE id = ? AND project_id = ?").get(assetId, projectId)) return null;
    if (typeof payload.script !== "string") return null;
    updateEpisode(assetId, payload as Parameters<typeof updateEpisode>[1]);
  } else if (assetType === "character") {
    if (!db.prepare("SELECT 1 FROM characters WHERE id = ? AND project_id = ?").get(assetId, projectId)) return null;
    updateCharacter(assetId, payload as Parameters<typeof updateCharacter>[1]);
  } else if (assetType === "shot") {
    if (!db.prepare("SELECT 1 FROM shots WHERE id = ? AND project_id = ?").get(assetId, projectId)) return null;
    updateShot(assetId, payload as Parameters<typeof updateShot>[1]);
  } else return null;
  return { id: String(revision.id), projectId, assetType, assetId, summary: String(revision.summary), payload, createdAt: String(revision.created_at) };
}

export function getDataDirectory(): string { return dataDir; }
export function getGeneratedDirectory(): string { return join(dataDir, "generated"); }
export function safeMediaPath(relativePath: string): string {
  const absolute = resolve(dataDir, relativePath);
  const root = `${resolve(dataDir)}${process.platform === "win32" ? "\\" : "/"}`;
  if (!absolute.startsWith(root)) throw new Error("Invalid media path");
  mkdirSync(dirname(absolute), { recursive: true });
  return absolute;
}
