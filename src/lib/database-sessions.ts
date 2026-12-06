import "server-only";

import { randomUUID } from "node:crypto";
import type { CreationSessionRecord, CreativeSessionSummary, ProjectChatRecord } from "./types";
import { clampEpisodeDuration } from "./production-limits";
import { parseJson } from "./database-mappers";
import { db } from "./database-connection";

function mapChatRow(row: Record<string, unknown>): ProjectChatRecord {
  return {
    role: row.role === "assistant" ? "assistant" : "user",
    text: String(row.text ?? ""),
    metadata: parseJson<Record<string, unknown>>(row.metadata_json as string | null),
    createdAt: String(row.created_at),
  };
}

export function listProjectChatMessages(projectId: string): ProjectChatRecord[] {
  return db
    .prepare(
      "SELECT role, text, metadata_json, created_at FROM project_chat_messages WHERE project_id = ? ORDER BY created_at, rowid",
    )
    .all(projectId)
    .map((row) => mapChatRow(row as Record<string, unknown>));
}

function listCreationSessionMessages(sessionId: string): ProjectChatRecord[] {
  return db
    .prepare(
      "SELECT role, text, metadata_json, created_at FROM creation_session_messages WHERE session_id = ? ORDER BY created_at, rowid",
    )
    .all(sessionId)
    .map((row) => mapChatRow(row as Record<string, unknown>));
}

function insertProjectChatMessagesPreservingTime(
  projectId: string,
  messages: ProjectChatRecord[],
): void {
  const insert = db.prepare(
    "INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  );
  for (const message of messages) {
    insert.run(
      randomUUID(),
      projectId,
      message.role,
      message.text,
      message.metadata ? JSON.stringify(message.metadata) : null,
      message.createdAt || new Date().toISOString(),
    );
  }
}

/** Copy linked creation/project session transcripts into the single project dialogue store. */
export function seedProjectChatFromSessions(projectId: string, sessionId?: string): number {
  const existingCount = (
    db
      .prepare("SELECT COUNT(*) AS count FROM project_chat_messages WHERE project_id = ?")
      .get(projectId) as { count: number }
  ).count;
  if (existingCount > 0) return 0;

  const messages: ProjectChatRecord[] = [];
  if (sessionId) {
    messages.push(...listCreationSessionMessages(sessionId));
  } else {
    const sessions = db
      .prepare(
        `SELECT id FROM creation_sessions
         WHERE project_id = ? AND status = 'created'
         ORDER BY CASE conversation_type WHEN 'creation' THEN 0 ELSE 1 END, created_at ASC, rowid ASC`,
      )
      .all(projectId) as Array<{ id: string }>;
    for (const session of sessions) messages.push(...listCreationSessionMessages(session.id));
  }
  if (!messages.length) return 0;
  insertProjectChatMessagesPreservingTime(projectId, messages);
  return messages.length;
}

/** One project dialogue history: prefer project_chat_messages; seed from linked sessions when empty. */
export function ensureProjectChatHistory(projectId: string): ProjectChatRecord[] {
  const ensure = db.transaction(() => {
    seedProjectChatFromSessions(projectId);
    return listProjectChatMessages(projectId);
  });
  return ensure.immediate();
}

export function appendProjectChatMessage(
  projectId: string,
  message: Pick<ProjectChatRecord, "role" | "text" | "metadata">,
): void {
  db.prepare(
    "INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(
    randomUUID(),
    projectId,
    message.role,
    message.text,
    message.metadata ? JSON.stringify(message.metadata) : null,
    new Date().toISOString(),
  );
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    projectId,
  );
}

export function replaceProjectChatMessages(
  projectId: string,
  messages: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">>,
): void {
  const replace = db.transaction(() => {
    db.prepare("DELETE FROM project_chat_messages WHERE project_id = ?").run(projectId);
    const insert = db.prepare(
      "INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const message of messages) {
      insert.run(
        randomUUID(),
        projectId,
        message.role,
        message.text,
        message.metadata ? JSON.stringify(message.metadata) : null,
        new Date().toISOString(),
      );
    }
    db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      projectId,
    );
  });
  replace();
}

export function getCreationSession(id: string): CreationSessionRecord | null {
  const row = db.prepare("SELECT * FROM creation_sessions WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  const currentDraft = parseJson<Record<string, unknown>>(row.current_draft_json as string | null);
  if (currentDraft && typeof currentDraft.targetDuration === "number")
    currentDraft.targetDuration = clampEpisodeDuration(currentDraft.targetDuration);
  return {
    id: String(row.id),
    conversationType: row.conversation_type === "project" ? "project" : "creation",
    presetId: row.preset_id ? String(row.preset_id) : null,
    currentDraft,
    creativeBrief: parseJson<CreationSessionRecord["creativeBrief"]>(
      row.creative_brief_json as string | null,
    ),
    awaitingConfirmation: Boolean(row.awaiting_confirmation),
    status: row.status === "created" ? "created" : "draft",
    projectId: row.project_id ? String(row.project_id) : null,
    messages: listCreationSessionMessages(id),
    updatedAt: String(row.updated_at),
  };
}

export function createCreationSession(input: {
  id: string;
  conversationType?: "creation" | "project";
  projectId?: string | null;
  presetId?: string | null;
  currentDraft?: Record<string, unknown> | null;
  creativeBrief?: CreationSessionRecord["creativeBrief"];
  greeting?: Pick<ProjectChatRecord, "role" | "text" | "metadata">;
  messages?: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">>;
}): CreationSessionRecord {
  const create = db.transaction(() => {
    const now = new Date().toISOString();
    const result = db
      .prepare(
        "INSERT OR IGNORE INTO creation_sessions (id, conversation_type, preset_id, current_draft_json, creative_brief_json, awaiting_confirmation, status, project_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)",
      )
      .run(
        input.id,
        input.conversationType ?? "creation",
        input.presetId ?? null,
        input.currentDraft ? JSON.stringify(input.currentDraft) : null,
        input.creativeBrief ? JSON.stringify(input.creativeBrief) : null,
        input.conversationType === "project" ? "created" : "draft",
        input.projectId ?? null,
        now,
        now,
      );
    if (result.changes > 0 && input.messages?.length) {
      const insert = db.prepare(
        "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      );
      for (const message of input.messages.slice(-200)) {
        insert.run(
          randomUUID(),
          input.id,
          message.role,
          message.text.slice(0, 20_000),
          message.metadata ? JSON.stringify(message.metadata) : null,
          now,
        );
      }
    } else if (result.changes > 0 && input.greeting) {
      db.prepare(
        "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(
        randomUUID(),
        input.id,
        input.greeting.role,
        input.greeting.text,
        input.greeting.metadata ? JSON.stringify(input.greeting.metadata) : null,
        now,
      );
    }
  });
  create();
  return getCreationSession(input.id)!;
}

export function appendCreationSessionMessage(
  sessionId: string,
  message: Pick<ProjectChatRecord, "role" | "text" | "metadata">,
): boolean {
  const append = db.transaction(() => {
    const session = db
      .prepare("SELECT project_id, conversation_type, status FROM creation_sessions WHERE id = ?")
      .get(sessionId) as
      | { project_id: string | null; conversation_type: string; status: string }
      | undefined;
    if (!session || session.status !== "created") return false;
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      randomUUID(),
      sessionId,
      message.role,
      message.text,
      message.metadata ? JSON.stringify(message.metadata) : null,
      now,
    );
    db.prepare("UPDATE creation_sessions SET updated_at = ? WHERE id = ?").run(now, sessionId);
    if (session.project_id)
      db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, session.project_id);
    return true;
  });
  return append();
}

export function listCreativeSessions(): CreativeSessionSummary[] {
  // Drafts without a project stay as "创作草稿".
  // Created projects use one project dialogue entry; do not list nested project sessions.
  const rows = db
    .prepare(
      `SELECT sessions.id, sessions.conversation_type, sessions.status, sessions.project_id,
        projects.title AS project_title, sessions.current_draft_json, sessions.updated_at,
        (SELECT COUNT(*) FROM creation_session_messages messages WHERE messages.session_id = sessions.id) AS message_count,
        (SELECT text FROM creation_session_messages messages WHERE messages.session_id = sessions.id ORDER BY created_at DESC, rowid DESC LIMIT 1) AS latest_message,
        (SELECT text FROM creation_session_messages messages WHERE messages.session_id = sessions.id AND role = 'user' ORDER BY created_at, rowid LIMIT 1) AS first_user_message
       FROM creation_sessions sessions
       LEFT JOIN projects ON projects.id = sessions.project_id
       WHERE sessions.project_id IS NULL
         AND sessions.status = 'draft'
         AND sessions.conversation_type = 'creation'
       ORDER BY sessions.updated_at DESC, sessions.created_at DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((row) => {
    const currentDraft = parseJson<Record<string, unknown>>(
      row.current_draft_json as string | null,
    );
    const firstUserMessage = String(row.first_user_message ?? "").trim();
    const draftTitle = typeof currentDraft?.title === "string" ? currentDraft.title.trim() : "";
    return {
      id: String(row.id),
      conversationType: "creation" as const,
      status: "draft" as const,
      projectId: null,
      projectTitle: null,
      title: draftTitle || firstUserMessage.slice(0, 48) || "新建短剧对话",
      preview: String(row.latest_message ?? ""),
      messageCount: Number(row.message_count ?? 0),
      updatedAt: String(row.updated_at),
    };
  });
}

export function deleteCreativeSession(id: string): boolean {
  return db.prepare("DELETE FROM creation_sessions WHERE id = ?").run(id).changes > 0;
}

export function saveCreationSession(
  id: string,
  input: {
    presetId?: string | null;
    currentDraft?: Record<string, unknown> | null;
    creativeBrief?: CreationSessionRecord["creativeBrief"];
    awaitingConfirmation?: boolean;
  },
  messages: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">>,
): void {
  const save = db.transaction(() => {
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO creation_sessions (id, preset_id, current_draft_json, creative_brief_json, awaiting_confirmation, status, created_at, updated_at) VALUES (?, ?, ?, ?, COALESCE(?, 0), 'draft', ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET preset_id = COALESCE(excluded.preset_id, creation_sessions.preset_id), " +
        "current_draft_json = excluded.current_draft_json, creative_brief_json = COALESCE(excluded.creative_brief_json, creation_sessions.creative_brief_json), " +
        "awaiting_confirmation = COALESCE(excluded.awaiting_confirmation, creation_sessions.awaiting_confirmation), updated_at = excluded.updated_at " +
        "WHERE creation_sessions.status = 'draft'",
    ).run(
      id,
      input.presetId ?? null,
      input.currentDraft ? JSON.stringify(input.currentDraft) : null,
      input.creativeBrief ? JSON.stringify(input.creativeBrief) : null,
      input.awaitingConfirmation === undefined ? null : input.awaitingConfirmation ? 1 : 0,
      now,
      now,
    );
    const session = db.prepare("SELECT status FROM creation_sessions WHERE id = ?").get(id) as
      | { status: string }
      | undefined;
    if (!session || session.status !== "draft") return;
    db.prepare("DELETE FROM creation_session_messages WHERE session_id = ?").run(id);
    const insert = db.prepare(
      "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const message of messages) {
      insert.run(
        randomUUID(),
        id,
        message.role,
        message.text,
        message.metadata ? JSON.stringify(message.metadata) : null,
        now,
      );
    }
  });
  save();
}

export function attachCreationSessionToProject(
  sessionId: string,
  projectId: string,
  currentDraft: Record<string, unknown>,
  messages: Array<Pick<ProjectChatRecord, "role" | "text" | "metadata">>,
  creativeBrief?: CreationSessionRecord["creativeBrief"],
): void {
  const attach = db.transaction(() => {
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO creation_sessions (id, current_draft_json, creative_brief_json, awaiting_confirmation, status, project_id, created_at, updated_at) VALUES (?, ?, ?, 0, 'created', ?, ?, ?) " +
        "ON CONFLICT(id) DO UPDATE SET current_draft_json = excluded.current_draft_json, status = 'created', " +
        "creative_brief_json = COALESCE(excluded.creative_brief_json, creation_sessions.creative_brief_json), awaiting_confirmation = 0, " +
        "project_id = excluded.project_id, updated_at = excluded.updated_at",
    ).run(
      sessionId,
      JSON.stringify(currentDraft),
      creativeBrief ? JSON.stringify(creativeBrief) : null,
      projectId,
      now,
      now,
    );
    db.prepare("DELETE FROM creation_session_messages WHERE session_id = ?").run(sessionId);
    db.prepare("DELETE FROM project_chat_messages WHERE project_id = ?").run(projectId);
    const insertSession = db.prepare(
      "INSERT INTO creation_session_messages (id, session_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    const insertProject = db.prepare(
      "INSERT INTO project_chat_messages (id, project_id, role, text, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const message of messages) {
      const metadata = message.metadata ? JSON.stringify(message.metadata) : null;
      insertSession.run(randomUUID(), sessionId, message.role, message.text, metadata, now);
      insertProject.run(randomUUID(), projectId, message.role, message.text, metadata, now);
    }
    db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, projectId);
  });
  attach();
}
