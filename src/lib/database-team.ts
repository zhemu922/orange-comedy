import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./database-connection";
import { hashPassword } from "./password";
import { getAccessPassword, isAccessConfigured } from "./access-auth-config";
import {
  getSuperadminPasswordOverride,
  getSuperadminPhone,
  getSuperadminUsername,
} from "./auth-config";
import { normalizePhone } from "./phone";
import type {
  CostCategory,
  CostDashboard,
  CostDashboardBucket,
  CostLedgerEntry,
  CostRateCardEntry,
  SessionUser,
  TeamAsset,
  TeamBudgetSnapshot,
  TeamMember,
  TeamRole,
} from "./team-types";

function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export function mapSessionUser(row: Record<string, unknown>): SessionUser {
  return {
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as TeamRole,
    active: Number(row.active) === 1,
  };
}

export function getUserById(id: string): SessionUser | null {
  const row = db
    .prepare(
      "SELECT id, username, display_name, role, active FROM users WHERE id = ? AND active = 1",
    )
    .get(id) as Record<string, unknown> | undefined;
  return row ? mapSessionUser(row) : null;
}

export function getUserAuthRow(username: string): (SessionUser & { passwordHash: string }) | null {
  const row = db
    .prepare(
      "SELECT id, username, display_name, role, active, password_hash FROM users WHERE username = ? COLLATE NOCASE",
    )
    .get(username.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return { ...mapSessionUser(row), passwordHash: String(row.password_hash) };
}

export function listTeamMembers(): TeamMember[] {
  const since = monthStartIso();
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.active, u.created_at, u.updated_at,
        ub.monthly_limit_cents AS monthly_limit_cents,
        COALESCE((
          SELECT SUM(amount_cents) FROM cost_ledger
          WHERE user_id = u.id AND created_at >= ?
        ), 0) AS spent_cents
      FROM users u
      LEFT JOIN user_budgets ub ON ub.user_id = u.id
      WHERE u.active = 1
      ORDER BY
        CASE u.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END,
        u.created_at`,
    )
    .all(since) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    ...mapSessionUser(row),
    monthlyLimitCents:
      row.monthly_limit_cents === null || row.monthly_limit_cents === undefined
        ? null
        : Number(row.monthly_limit_cents),
    spentThisMonthCents: Number(row.spent_cents ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export function createTeamMember(input: {
  username: string;
  displayName: string;
  password: string;
  role: Exclude<TeamRole, "owner">;
  monthlyLimitCents?: number | null;
}): TeamMember {
  const id = randomUUID();
  const now = new Date().toISOString();
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    throw new Error("用户名需为 3–32 位字母、数字、点、下划线或短横线。");
  }
  if (input.password.length < 12) throw new Error("密码至少 12 个字符。");
  if (input.role === ("owner" as string)) throw new Error("不能直接创建 owner。");

  const insert = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      id,
      username,
      input.displayName.trim() || username,
      hashPassword(input.password),
      input.role,
      now,
      now,
    );
    if (input.monthlyLimitCents !== undefined) {
      db.prepare(
        `INSERT INTO user_budgets (user_id, monthly_limit_cents, updated_at) VALUES (?, ?, ?)`,
      ).run(id, input.monthlyLimitCents, now);
    }
  });
  insert.immediate();
  const member = listTeamMembers().find((item) => item.id === id);
  if (!member) throw new Error("创建成员失败。");
  return member;
}

export function updateTeamMember(
  userId: string,
  patch: {
    displayName?: string;
    role?: Exclude<TeamRole, "owner">;
    monthlyLimitCents?: number | null;
    password?: string;
  },
): TeamMember {
  const existing = db.prepare("SELECT id, role, active FROM users WHERE id = ?").get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!existing || Number(existing.active) !== 1) throw new Error("成员不存在。");
  if (String(existing.role) === "owner" && patch.role !== undefined) {
    throw new Error("不能修改 owner 角色。");
  }
  const now = new Date().toISOString();
  const apply = db.transaction(() => {
    if (patch.displayName !== undefined) {
      db.prepare("UPDATE users SET display_name = ?, updated_at = ? WHERE id = ?").run(
        patch.displayName.trim(),
        now,
        userId,
      );
    }
    if (patch.role !== undefined) {
      if (String(existing.role) === "owner") throw new Error("不能修改 owner 角色。");
      db.prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?").run(
        patch.role,
        now,
        userId,
      );
    }
    if (patch.password !== undefined) {
      if (patch.password.length < 12) throw new Error("密码至少 12 个字符。");
      db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
        hashPassword(patch.password),
        now,
        userId,
      );
    }
    if (patch.monthlyLimitCents !== undefined) {
      db.prepare(
        `INSERT INTO user_budgets (user_id, monthly_limit_cents, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET monthly_limit_cents = excluded.monthly_limit_cents, updated_at = excluded.updated_at`,
      ).run(userId, patch.monthlyLimitCents, now);
    }
  });
  apply.immediate();
  const member = listTeamMembers().find((item) => item.id === userId);
  if (!member) throw new Error("更新成员失败。");
  return member;
}

/** Deactivate member and transfer owned projects + team assets to `transferToUserId`. */
export function removeTeamMember(userId: string, transferToUserId: string): void {
  const target = db.prepare("SELECT id, role, active FROM users WHERE id = ?").get(userId) as
    | Record<string, unknown>
    | undefined;
  const recipient = db
    .prepare("SELECT id, active FROM users WHERE id = ?")
    .get(transferToUserId) as Record<string, unknown> | undefined;
  if (!target || Number(target.active) !== 1) throw new Error("成员不存在。");
  if (String(target.role) === "owner") throw new Error("不能移除 owner。");
  if (!recipient || Number(recipient.active) !== 1) throw new Error("接收人不存在。");
  if (userId === transferToUserId) throw new Error("接收人不能是被移除成员本人。");

  const now = new Date().toISOString();
  const run = db.transaction(() => {
    db.prepare("UPDATE projects SET owner_user_id = ? WHERE owner_user_id = ?").run(
      transferToUserId,
      userId,
    );
    db.prepare(
      "UPDATE team_assets SET owner_user_id = ?, updated_at = ? WHERE owner_user_id = ?",
    ).run(transferToUserId, now, userId);
    db.prepare("UPDATE users SET active = 0, updated_at = ? WHERE id = ?").run(now, userId);
  });
  run.immediate();
}

export function listRateCard(): CostRateCardEntry[] {
  const rates = db
    .prepare(
      "SELECT id, category, unit, unit_cost_cents, label, updated_at FROM cost_rate_card ORDER BY category, label",
    )
    .all() as Array<Record<string, unknown>>;
  return rates.map((row) => ({
    id: String(row.id),
    category: row.category as CostCategory,
    unit: String(row.unit),
    unitCostCents: Number(row.unit_cost_cents),
    label: String(row.label),
    updatedAt: String(row.updated_at),
  }));
}

export function getTeamBudgetSnapshot(): TeamBudgetSnapshot {
  const since = monthStartIso();
  const budget = db
    .prepare("SELECT monthly_limit_cents, currency FROM team_budget WHERE id = 'default'")
    .get() as Record<string, unknown> | undefined;
  const spent = db
    .prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM cost_ledger WHERE created_at >= ?",
    )
    .get(since) as { total: number };

  return {
    teamMonthlyLimitCents:
      budget?.monthly_limit_cents === null || budget?.monthly_limit_cents === undefined
        ? null
        : Number(budget.monthly_limit_cents),
    teamSpentThisMonthCents: Number(spent.total ?? 0),
    currency: String(budget?.currency ?? "CNY"),
    rates: listRateCard(),
  };
}

export function setTeamMonthlyLimit(limitCents: number | null): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO team_budget (id, monthly_limit_cents, currency, updated_at)
     VALUES ('default', ?, 'CNY', ?)
     ON CONFLICT(id) DO UPDATE SET monthly_limit_cents = excluded.monthly_limit_cents, updated_at = excluded.updated_at`,
  ).run(limitCents, now);
}

export function setProjectBudget(projectId: string, limitCents: number | null): void {
  const now = new Date().toISOString();
  if (limitCents === null) {
    db.prepare("DELETE FROM project_budgets WHERE project_id = ?").run(projectId);
    return;
  }
  db.prepare(
    `INSERT INTO project_budgets (project_id, limit_cents, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(project_id) DO UPDATE SET limit_cents = excluded.limit_cents, updated_at = excluded.updated_at`,
  ).run(projectId, limitCents, now);
}

export function getProjectBudget(projectId: string): {
  limitCents: number | null;
  spentCents: number;
} {
  const row = db
    .prepare("SELECT limit_cents FROM project_budgets WHERE project_id = ?")
    .get(projectId) as { limit_cents: number } | undefined;
  const spent = db
    .prepare("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM cost_ledger WHERE project_id = ?")
    .get(projectId) as { total: number };
  return {
    limitCents: row ? Number(row.limit_cents) : null,
    spentCents: Number(spent.total ?? 0),
  };
}

export function getUserMonthSpend(userId: string): number {
  const spent = db
    .prepare(
      "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM cost_ledger WHERE user_id = ? AND created_at >= ?",
    )
    .get(userId, monthStartIso()) as { total: number };
  return Number(spent.total ?? 0);
}

export function getUserMonthlyLimit(userId: string): number | null {
  const row = db
    .prepare("SELECT monthly_limit_cents FROM user_budgets WHERE user_id = ?")
    .get(userId) as { monthly_limit_cents: number | null } | undefined;
  if (!row || row.monthly_limit_cents === null || row.monthly_limit_cents === undefined)
    return null;
  return Number(row.monthly_limit_cents);
}

export function getRate(category: CostCategory): CostRateCardEntry | null {
  const row = db
    .prepare(
      "SELECT id, category, unit, unit_cost_cents, label, updated_at FROM cost_rate_card WHERE category = ? ORDER BY label LIMIT 1",
    )
    .get(category) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    category: row.category as CostCategory,
    unit: String(row.unit),
    unitCostCents: Number(row.unit_cost_cents),
    label: String(row.label),
    updatedAt: String(row.updated_at),
  };
}

export function upsertRateCard(entry: {
  category: CostCategory;
  unit: string;
  unitCostCents: number;
  label: string;
}): CostRateCardEntry {
  const now = new Date().toISOString();
  const existing = db
    .prepare("SELECT id FROM cost_rate_card WHERE category = ? AND unit = ? LIMIT 1")
    .get(entry.category, entry.unit) as { id: string } | undefined;
  const id = existing?.id ?? randomUUID();
  db.prepare(
    `INSERT INTO cost_rate_card (id, category, unit, unit_cost_cents, label, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       unit_cost_cents = excluded.unit_cost_cents,
       label = excluded.label,
       updated_at = excluded.updated_at`,
  ).run(id, entry.category, entry.unit, entry.unitCostCents, entry.label, now);
  return getRate(entry.category)!;
}

export function recordCostLedger(input: {
  userId: string;
  projectId?: string | null;
  jobId?: string | null;
  category: CostCategory;
  provider?: string | null;
  model?: string | null;
  quantity: number;
  unit: string;
  unitCostCents: number;
  note?: string | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  totalTokens?: number | null;
  amountCents?: number | null;
}): CostLedgerEntry {
  const id = randomUUID();
  const now = new Date().toISOString();
  const amountCents =
    input.amountCents !== undefined && input.amountCents !== null
      ? Math.max(0, Math.round(input.amountCents))
      : Math.max(0, Math.round(input.quantity * input.unitCostCents));
  db.prepare(
    `INSERT INTO cost_ledger (
      id, user_id, project_id, job_id, category, provider, model,
      quantity, unit, unit_cost_cents, amount_cents, note,
      prompt_tokens, completion_tokens, total_tokens, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.userId,
    input.projectId ?? null,
    input.jobId ?? null,
    input.category,
    input.provider ?? null,
    input.model ?? null,
    input.quantity,
    input.unit,
    input.unitCostCents,
    amountCents,
    input.note ?? null,
    input.promptTokens ?? null,
    input.completionTokens ?? null,
    input.totalTokens ?? null,
    now,
  );
  return {
    id,
    userId: input.userId,
    projectId: input.projectId ?? null,
    jobId: input.jobId ?? null,
    category: input.category,
    provider: input.provider ?? null,
    model: input.model ?? null,
    quantity: input.quantity,
    unit: input.unit,
    unitCostCents: input.unitCostCents,
    amountCents,
    note: input.note ?? null,
    promptTokens: input.promptTokens ?? null,
    completionTokens: input.completionTokens ?? null,
    totalTokens: input.totalTokens ?? null,
    createdAt: now,
  };
}

function mapLedgerRow(row: Record<string, unknown>): CostLedgerEntry {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    projectId: row.project_id ? String(row.project_id) : null,
    jobId: row.job_id ? String(row.job_id) : null,
    category: row.category as CostCategory,
    provider: row.provider ? String(row.provider) : null,
    model: row.model ? String(row.model) : null,
    quantity: Number(row.quantity),
    unit: String(row.unit),
    unitCostCents: Number(row.unit_cost_cents),
    amountCents: Number(row.amount_cents),
    note: row.note ? String(row.note) : null,
    promptTokens:
      row.prompt_tokens === null || row.prompt_tokens === undefined
        ? null
        : Number(row.prompt_tokens),
    completionTokens:
      row.completion_tokens === null || row.completion_tokens === undefined
        ? null
        : Number(row.completion_tokens),
    totalTokens:
      row.total_tokens === null || row.total_tokens === undefined ? null : Number(row.total_tokens),
    createdAt: String(row.created_at),
  };
}

export function listCostLedger(limit = 100): CostLedgerEntry[] {
  const rows = db
    .prepare(
      `SELECT id, user_id, project_id, job_id, category, provider, model,
        quantity, unit, unit_cost_cents, amount_cents, note,
        prompt_tokens, completion_tokens, total_tokens, created_at
       FROM cost_ledger ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
    .all(Math.min(Math.max(limit, 1), 500)) as Array<Record<string, unknown>>;
  return rows.map(mapLedgerRow);
}

export function hasCostEntryForJob(jobId: string): boolean {
  if (!jobId.trim()) return false;
  const row = db.prepare("SELECT 1 AS ok FROM cost_ledger WHERE job_id = ? LIMIT 1").get(jobId) as
    | { ok: number }
    | undefined;
  return Boolean(row);
}

function monthRangeIso(now = new Date()): { from: string; to: string } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from: from.toISOString(), to: to.toISOString() };
}

const CATEGORY_LABELS: Record<CostCategory, string> = {
  text: "文本",
  image: "图像",
  video: "视频",
  other: "其他",
};

export function getCostDashboard(input?: {
  from?: string | null;
  to?: string | null;
  projectId?: string | null;
  limit?: number;
}): CostDashboard {
  const defaults = monthRangeIso();
  const from = input?.from?.trim() || defaults.from;
  const to = input?.to?.trim() || defaults.to;
  const projectId = input?.projectId?.trim() || null;
  const recentLimit = Math.min(Math.max(input?.limit ?? 40, 1), 200);

  const wherePlain = projectId
    ? "created_at >= ? AND created_at < ? AND project_id = ?"
    : "created_at >= ? AND created_at < ?";
  const wherePrefixed = projectId
    ? "cost_ledger.created_at >= ? AND cost_ledger.created_at < ? AND cost_ledger.project_id = ?"
    : "cost_ledger.created_at >= ? AND cost_ledger.created_at < ?";
  const params = projectId ? [from, to, projectId] : [from, to];

  const totalsRow = db
    .prepare(
      `SELECT
         COALESCE(SUM(amount_cents), 0) AS amount_cents,
         COUNT(*) AS entries,
         COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
         COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
         COALESCE(SUM(total_tokens), 0) AS total_tokens
       FROM cost_ledger WHERE ${wherePlain}`,
    )
    .get(...params) as Record<string, unknown>;

  const byCategoryRows = db
    .prepare(
      `SELECT category AS key,
         COALESCE(SUM(amount_cents), 0) AS amount_cents,
         COALESCE(SUM(quantity), 0) AS quantity,
         COUNT(*) AS entries
       FROM cost_ledger WHERE ${wherePlain}
       GROUP BY category ORDER BY amount_cents DESC`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const byDayRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS key,
         COALESCE(SUM(amount_cents), 0) AS amount_cents,
         COALESCE(SUM(quantity), 0) AS quantity,
         COUNT(*) AS entries
       FROM cost_ledger WHERE ${wherePlain}
       GROUP BY substr(created_at, 1, 10) ORDER BY key ASC`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const byProjectRows = db
    .prepare(
      `SELECT
         cost_ledger.project_id AS key,
         COALESCE(projects.title, CASE WHEN cost_ledger.project_id IS NULL THEN '未关联项目' ELSE cost_ledger.project_id END) AS label,
         COALESCE(SUM(cost_ledger.amount_cents), 0) AS amount_cents,
         COALESCE(SUM(cost_ledger.quantity), 0) AS quantity,
         COUNT(*) AS entries
       FROM cost_ledger
       LEFT JOIN projects ON projects.id = cost_ledger.project_id
       WHERE ${wherePrefixed}
       GROUP BY cost_ledger.project_id
       ORDER BY amount_cents DESC
       LIMIT 30`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const byMemberRows = db
    .prepare(
      `SELECT
         cost_ledger.user_id AS key,
         COALESCE(users.display_name, cost_ledger.user_id) AS label,
         COALESCE(SUM(cost_ledger.amount_cents), 0) AS amount_cents,
         COALESCE(SUM(cost_ledger.quantity), 0) AS quantity,
         COUNT(*) AS entries
       FROM cost_ledger
       LEFT JOIN users ON users.id = cost_ledger.user_id
       WHERE ${wherePrefixed}
       GROUP BY cost_ledger.user_id
       ORDER BY amount_cents DESC`,
    )
    .all(...params) as Array<Record<string, unknown>>;

  const recentRows = db
    .prepare(
      `SELECT id, user_id, project_id, job_id, category, provider, model,
        quantity, unit, unit_cost_cents, amount_cents, note,
        prompt_tokens, completion_tokens, total_tokens, created_at
       FROM cost_ledger WHERE ${wherePlain}
       ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
    .all(...params, recentLimit) as Array<Record<string, unknown>>;

  const toBucket = (
    rows: Array<Record<string, unknown>>,
    labelFor: (row: Record<string, unknown>) => string,
  ): CostDashboardBucket[] =>
    rows.map((row) => ({
      key: String(row.key ?? ""),
      label: labelFor(row),
      amountCents: Number(row.amount_cents ?? 0),
      entries: Number(row.entries ?? 0),
      quantity: Number(row.quantity ?? 0),
    }));

  return {
    range: { from, to },
    totals: {
      amountCents: Number(totalsRow.amount_cents ?? 0),
      entries: Number(totalsRow.entries ?? 0),
      promptTokens: Number(totalsRow.prompt_tokens ?? 0),
      completionTokens: Number(totalsRow.completion_tokens ?? 0),
      totalTokens: Number(totalsRow.total_tokens ?? 0),
    },
    byCategory: toBucket(byCategoryRows, (row) => {
      const key = String(row.key ?? "other") as CostCategory;
      return CATEGORY_LABELS[key] ?? key;
    }),
    byDay: toBucket(byDayRows, (row) => String(row.key ?? "")),
    byProject: toBucket(byProjectRows, (row) => String(row.label ?? row.key ?? "未关联项目")),
    byMember: toBucket(byMemberRows, (row) => String(row.label ?? row.key ?? "未知成员")),
    recent: recentRows.map(mapLedgerRow),
  };
}

export function listTeamAssets(): TeamAsset[] {
  const rows = db
    .prepare(
      "SELECT id, kind, name, payload_json, owner_user_id, created_at, updated_at FROM team_assets ORDER BY updated_at DESC",
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    kind: row.kind as TeamAsset["kind"],
    name: String(row.name),
    payload: JSON.parse(String(row.payload_json || "{}")) as Record<string, unknown>,
    ownerUserId: String(row.owner_user_id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export function createTeamAsset(input: {
  kind: TeamAsset["kind"];
  name: string;
  payload: Record<string, unknown>;
  ownerUserId: string;
}): TeamAsset {
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO team_assets (id, kind, name, payload_json, owner_user_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.kind,
    input.name.trim(),
    JSON.stringify(input.payload),
    input.ownerUserId,
    now,
    now,
  );
  return listTeamAssets().find((item) => item.id === id)!;
}

export function deleteTeamAsset(id: string): boolean {
  const result = db.prepare("DELETE FROM team_assets WHERE id = ?").run(id);
  return result.changes > 0;
}

export function countUsers(): number {
  const row = db.prepare("SELECT COUNT(*) AS total FROM users").get() as { total: number };
  return Number(row.total ?? 0);
}

let superadminSyncedThisProcess = false;

/**
 * Align owner username/password with env. Intentionally not called on every
 * authenticated request — scrypt hashing would stall navigation.
 */
export function syncSuperadminCredentialsFromEnv(): void {
  if (!isAccessConfigured()) return;
  if (superadminSyncedThisProcess) return;
  if (countUsers() === 0) return;

  const password = getSuperadminPasswordOverride() ?? getAccessPassword();
  const username = getSuperadminUsername();
  const now = new Date().toISOString();
  const phoneRaw = getSuperadminPhone();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const owner = db
    .prepare("SELECT id FROM users WHERE role = 'owner' ORDER BY created_at ASC LIMIT 1")
    .get() as { id: string } | undefined;
  if (!owner) return;

  db.prepare(
    `UPDATE users
     SET username = ?,
         display_name = CASE
           WHEN display_name IS NULL OR trim(display_name) = '' THEN 'Super Admin'
           ELSE display_name
         END,
         password_hash = ?,
         updated_at = ?
     WHERE id = ?`,
  ).run(username, hashPassword(password), now, owner.id);

  if (phone) {
    db.prepare(
      `UPDATE users SET phone = ?, phone_verified_at = COALESCE(phone_verified_at, ?), updated_at = ?
       WHERE id = ?`,
    ).run(phone, now, now, owner.id);
  }

  superadminSyncedThisProcess = true;
}

/** Ensure superadmin (owner) exists. Hot path — must stay cheap when users already exist. */
export function ensureTeamBootstrap(): void {
  if (!isAccessConfigured()) return;
  if (countUsers() > 0) return;

  const password = getSuperadminPasswordOverride() ?? getAccessPassword();
  const username = getSuperadminUsername();
  const now = new Date().toISOString();
  const ownerId = randomUUID();
  const phoneRaw = getSuperadminPhone();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;

  const seed = db.transaction(() => {
    db.prepare(
      `INSERT INTO users (
         id, username, display_name, password_hash, role, active,
         phone, phone_verified_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, 'owner', 1, ?, ?, ?, ?)`,
    ).run(
      ownerId,
      username,
      "Super Admin",
      hashPassword(password),
      phone,
      phone ? now : null,
      now,
      now,
    );

    db.prepare(
      `INSERT INTO team_budget (id, monthly_limit_cents, currency, updated_at)
       VALUES ('default', NULL, 'CNY', ?)
       ON CONFLICT(id) DO NOTHING`,
    ).run(now);

    const rates: Array<{
      category: CostCategory;
      unit: string;
      unitCostCents: number;
      label: string;
    }> = [
      { category: "text", unit: "1k_tokens", unitCostCents: 2, label: "文本 · 每千 token" },
      { category: "image", unit: "image", unitCostCents: 50, label: "图像 · 每张" },
      { category: "video", unit: "second", unitCostCents: 80, label: "视频 · 每秒" },
    ];
    for (const rate of rates) {
      db.prepare(
        `INSERT INTO cost_rate_card (id, category, unit, unit_cost_cents, label, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(randomUUID(), rate.category, rate.unit, rate.unitCostCents, rate.label, now);
    }

    db.prepare("UPDATE projects SET owner_user_id = ? WHERE owner_user_id IS NULL").run(ownerId);
  });
  seed.immediate();
  superadminSyncedThisProcess = true;
}
