import "server-only";

import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { MAX_EPISODE_DURATION_SECONDS } from "./production-limits";

export function initializeDatabaseSchema(db: Database.Database): void {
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
    target_duration INTEGER NOT NULL DEFAULT 60,
    creative_brief_json TEXT,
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
  CREATE TABLE IF NOT EXISTS creation_sessions (
    id TEXT PRIMARY KEY,
    preset_id TEXT,
    current_draft_json TEXT,
    creative_brief_json TEXT,
    awaiting_confirmation INTEGER NOT NULL DEFAULT 0,
    conversation_type TEXT NOT NULL DEFAULT 'creation' CHECK (conversation_type IN ('creation', 'project')),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'created')),
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS creation_session_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES creation_sessions(id) ON DELETE CASCADE,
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
    payload_json TEXT,
    worker_id TEXT,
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
  CREATE TABLE IF NOT EXISTS skill_activations (
    stage_id TEXT PRIMARY KEY,
    skill_id TEXT NOT NULL,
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
  CREATE INDEX IF NOT EXISTS idx_jobs_queue ON jobs(status, created_at);
  CREATE INDEX IF NOT EXISTS idx_events_job ON job_events(job_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_project_chat_messages ON project_chat_messages(project_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_creation_session_messages ON creation_session_messages(session_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_custom_skills_stage ON custom_skills(stage_id, active);
  CREATE INDEX IF NOT EXISTS idx_skill_activations_skill ON skill_activations(skill_id);
  CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_asset_revisions_asset ON asset_revisions(project_id, asset_type, asset_id, created_at DESC);
`);

  const projectColumns = db.pragma("table_info(projects)") as Array<{ name: string }>;
  if (!projectColumns.some((column) => column.name === "final_video_path")) {
    db.exec("ALTER TABLE projects ADD COLUMN final_video_path TEXT");
  }
  if (!projectColumns.some((column) => column.name === "deleted_at"))
    db.exec("ALTER TABLE projects ADD COLUMN deleted_at TEXT");
  if (!projectColumns.some((column) => column.name === "creative_brief_json"))
    db.exec("ALTER TABLE projects ADD COLUMN creative_brief_json TEXT");
  // Bring legacy projects onto the platform ceiling without touching their story assets.
  db.prepare("UPDATE projects SET target_duration = ? WHERE target_duration > ?").run(
    MAX_EPISODE_DURATION_SECONDS,
    MAX_EPISODE_DURATION_SECONDS,
  );

  const episodeColumns = db.pragma("table_info(episodes)") as Array<{ name: string }>;
  if (!episodeColumns.some((column) => column.name === "foreshadowing"))
    db.exec("ALTER TABLE episodes ADD COLUMN foreshadowing TEXT NOT NULL DEFAULT ''");

  if (!episodeColumns.some((column) => column.name === "final_video_path"))
    db.exec("ALTER TABLE episodes ADD COLUMN final_video_path TEXT");

  const creationSessionColumns = db.pragma("table_info(creation_sessions)") as Array<{
    name: string;
  }>;
  if (!creationSessionColumns.some((column) => column.name === "conversation_type"))
    db.exec(
      "ALTER TABLE creation_sessions ADD COLUMN conversation_type TEXT NOT NULL DEFAULT 'creation'",
    );
  if (!creationSessionColumns.some((column) => column.name === "creative_brief_json"))
    db.exec("ALTER TABLE creation_sessions ADD COLUMN creative_brief_json TEXT");
  if (!creationSessionColumns.some((column) => column.name === "awaiting_confirmation"))
    db.exec(
      "ALTER TABLE creation_sessions ADD COLUMN awaiting_confirmation INTEGER NOT NULL DEFAULT 0",
    );
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_creation_sessions_project_type ON creation_sessions(project_id, conversation_type, updated_at DESC)",
  );

  // Preserve legacy project-wide chats as independent sessions without duplicating
  // the creation transcript that was mirrored into project_chat_messages.
  const migrateLegacyProjectChats = db.transaction(() => {
    const projectsWithChats = db
      .prepare("SELECT DISTINCT project_id FROM project_chat_messages ORDER BY project_id")
      .all() as Array<{ project_id: string }>;
    const projectMessages = db.prepare(
      "SELECT role, text, metadata_json, created_at FROM project_chat_messages WHERE project_id = ? ORDER BY created_at, rowid",
    );
    const creationSessions = db.prepare(
      "SELECT id FROM creation_sessions WHERE project_id = ? AND status = 'created' ORDER BY updated_at DESC",
    );
    const sessionMessages = db.prepare(
      "SELECT role, text FROM creation_session_messages WHERE session_id = ? ORDER BY created_at, rowid",
    );
    const hasProjectSession = db.prepare(
      "SELECT 1 FROM creation_sessions WHERE project_id = ? AND conversation_type = 'project' LIMIT 1",
    );
    const createSession = db.prepare(
      "INSERT INTO creation_sessions (id, conversation_type, status, project_id, created_at, updated_at) VALUES (?, 'project', 'created', ?, ?, ?)",
    );
    const insertMessage = db.prepare(
      "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );

    for (const project of projectsWithChats) {
      if (hasProjectSession.get(project.project_id)) continue;
      const messages = projectMessages.all(project.project_id) as Array<{
        role: string;
        text: string;
        metadata_json: string | null;
        created_at: string;
      }>;
      let transcriptStart = 0;
      for (const session of creationSessions.all(project.project_id) as Array<{ id: string }>) {
        const transcript = sessionMessages.all(session.id) as Array<{
          role: string;
          text: string;
        }>;
        if (
          transcript.length <= messages.length &&
          transcript.every(
            (message, index) =>
              message.role === messages[index]?.role && message.text === messages[index]?.text,
          )
        ) {
          transcriptStart = Math.max(transcriptStart, transcript.length);
        }
      }
      const remaining = messages.slice(transcriptStart);
      if (!remaining.length) continue;
      const id = randomUUID();
      const now = new Date().toISOString();
      createSession.run(id, project.project_id, remaining[0].created_at || now, now);
      for (const message of remaining) {
        insertMessage.run(
          randomUUID(),
          id,
          message.role,
          message.text,
          message.metadata_json,
          message.created_at,
        );
      }
    }
  });
  migrateLegacyProjectChats();

  const jobColumns = db.pragma("table_info(jobs)") as Array<{ name: string }>;
  if (!jobColumns.some((column) => column.name === "payload_json"))
    db.exec("ALTER TABLE jobs ADD COLUMN payload_json TEXT");
  if (!jobColumns.some((column) => column.name === "worker_id"))
    db.exec("ALTER TABLE jobs ADD COLUMN worker_id TEXT");

  const eventColumns = db.pragma("table_info(job_events)") as Array<{ name: string }>;
  for (const column of ["agent_name", "skill_id", "tool_name", "provider", "detail"]) {
    if (!eventColumns.some((item) => item.name === column))
      db.exec(`ALTER TABLE job_events ADD COLUMN ${column} TEXT`);
  }

  // Additive activation table for multi-builtin-per-stage (safe if CREATE already ran).
  db.exec(`
    CREATE TABLE IF NOT EXISTS skill_activations (
      stage_id TEXT PRIMARY KEY,
      skill_id TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_skill_activations_skill ON skill_activations(skill_id);
  `);

  // Team / multi-user commercial foundation (single workspace org).
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_budgets (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      monthly_limit_cents INTEGER,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team_budget (
      id TEXT PRIMARY KEY CHECK (id = 'default'),
      monthly_limit_cents INTEGER,
      currency TEXT NOT NULL DEFAULT 'CNY',
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS project_budgets (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      limit_cents INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cost_rate_card (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('text', 'image', 'video', 'other')),
      unit TEXT NOT NULL,
      unit_cost_cents INTEGER NOT NULL,
      label TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS cost_ledger (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
      job_id TEXT REFERENCES jobs(id) ON DELETE SET NULL,
      category TEXT NOT NULL CHECK (category IN ('text', 'image', 'video', 'other')),
      provider TEXT,
      model TEXT,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_cost_cents INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS team_assets (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('character')),
      name TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      owner_user_id TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_users_active_role ON users(active, role);
    CREATE INDEX IF NOT EXISTS idx_cost_ledger_created ON cost_ledger(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cost_ledger_user_created ON cost_ledger(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_cost_ledger_project ON cost_ledger(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_team_assets_owner ON team_assets(owner_user_id, updated_at DESC);
  `);

  const projectOwnerColumns = db.pragma("table_info(projects)") as Array<{ name: string }>;
  if (!projectOwnerColumns.some((column) => column.name === "owner_user_id")) {
    db.exec("ALTER TABLE projects ADD COLUMN owner_user_id TEXT");
  }

  const ledgerColumns = db.pragma("table_info(cost_ledger)") as Array<{ name: string }>;
  for (const column of ["prompt_tokens", "completion_tokens", "total_tokens"] as const) {
    if (!ledgerColumns.some((item) => item.name === column)) {
      db.exec(`ALTER TABLE cost_ledger ADD COLUMN ${column} INTEGER`);
    }
  }

  const userColumns = db.pragma("table_info(users)") as Array<{ name: string }>;
  for (const column of [
    "phone",
    "phone_verified_at",
    "email",
    "email_verified_at",
    "last_login_at",
  ] as const) {
    if (!userColumns.some((item) => item.name === column)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${column} TEXT`);
    }
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique
      ON users(phone) WHERE phone IS NOT NULL AND phone != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
      ON users(email) WHERE email IS NOT NULL AND email != '';
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS verification_challenges (
      id TEXT PRIMARY KEY,
      channel TEXT NOT NULL CHECK (channel IN ('sms', 'email')),
      purpose TEXT NOT NULL,
      target_normalized TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      created_ip TEXT,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_verification_target
      ON verification_challenges(channel, purpose, target_normalized, created_at DESC);
  `);

  // Explicit org teams: membership is opt-in (create or accept invite), not "all users".
  db.exec(`
    CREATE TABLE IF NOT EXISTS org_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS org_team_members (
      team_id TEXT NOT NULL REFERENCES org_teams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (team_id, user_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_org_team_members_user
      ON org_team_members(user_id);
    CREATE TABLE IF NOT EXISTS org_team_invites (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES org_teams(id) ON DELETE CASCADE,
      invitee_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
      invited_by TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'cancelled', 'rejected')),
      created_at TEXT NOT NULL,
      decided_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_org_team_invites_invitee
      ON org_team_invites(invitee_user_id, status, created_at DESC);
    CREATE TABLE IF NOT EXISTS org_team_removal_requests (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES org_teams(id) ON DELETE CASCADE,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      requested_by TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL,
      decided_at TEXT,
      decided_by TEXT REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS idx_org_team_removal_pending
      ON org_team_removal_requests(team_id, status, created_at DESC);
    CREATE TABLE IF NOT EXISTS org_team_budgets (
      team_id TEXT PRIMARY KEY REFERENCES org_teams(id) ON DELETE CASCADE,
      monthly_limit_cents INTEGER,
      currency TEXT NOT NULL DEFAULT 'CNY',
      updated_at TEXT NOT NULL
    );
  `);
}
