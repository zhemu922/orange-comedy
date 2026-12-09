import "server-only";

import { randomUUID } from "node:crypto";
import { db } from "./database-connection";
import type { TeamMember, TeamRole } from "./team-types";

export type OrgTeam = {
  id: string;
  name: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type OrgTeamMembership = {
  teamId: string;
  userId: string;
  role: TeamRole;
  joinedAt: string;
  teamName: string;
};

export type OrgTeamInvite = {
  id: string;
  teamId: string;
  teamName: string;
  inviteeUserId: string;
  inviteeUsername: string;
  inviteeDisplayName: string;
  role: Exclude<TeamRole, "owner">;
  invitedBy: string;
  invitedByName: string;
  status: "pending" | "accepted" | "cancelled" | "rejected";
  createdAt: string;
};

export type OrgTeamRemovalRequest = {
  id: string;
  teamId: string;
  targetUserId: string;
  targetDisplayName: string;
  targetUsername: string;
  requestedBy: string;
  requestedByName: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
};

function monthStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export function getMembershipForUser(userId: string): OrgTeamMembership | null {
  const row = db
    .prepare(
      `SELECT m.team_id, m.user_id, m.role, m.joined_at, t.name AS team_name
       FROM org_team_members m
       JOIN org_teams t ON t.id = m.team_id
       WHERE m.user_id = ?`,
    )
    .get(userId) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    teamId: String(row.team_id),
    userId: String(row.user_id),
    role: row.role as TeamRole,
    joinedAt: String(row.joined_at),
    teamName: String(row.team_name),
  };
}

export function getOrgTeam(teamId: string): OrgTeam | null {
  const row = db.prepare("SELECT * FROM org_teams WHERE id = ?").get(teamId) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listOrgTeamMembers(teamId: string): TeamMember[] {
  const since = monthStartIso();
  const rows = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, m.role, u.active, u.created_at, u.updated_at,
        ub.monthly_limit_cents AS monthly_limit_cents,
        COALESCE((
          SELECT SUM(amount_cents) FROM cost_ledger
          WHERE user_id = u.id AND created_at >= ?
        ), 0) AS spent_cents
      FROM org_team_members m
      JOIN users u ON u.id = m.user_id
      LEFT JOIN user_budgets ub ON ub.user_id = u.id
      WHERE m.team_id = ? AND u.active = 1
      ORDER BY
        CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END,
        m.joined_at`,
    )
    .all(since, teamId) as Array<Record<string, unknown>>;

  return rows.map((row) => ({
    id: String(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as TeamRole,
    active: Number(row.active) === 1,
    monthlyLimitCents:
      row.monthly_limit_cents === null || row.monthly_limit_cents === undefined
        ? null
        : Number(row.monthly_limit_cents),
    spentThisMonthCents: Number(row.spent_cents ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));
}

export function createOrgTeam(input: { name: string; createdBy: string }): OrgTeam {
  const name = input.name.trim();
  if (!name || name.length > 64) throw new Error("请填写有效的团队名称。");
  if (getMembershipForUser(input.createdBy)) {
    throw new Error("你已加入团队，一期仅支持同时属于一个团队。");
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO org_teams (id, name, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(id, name, input.createdBy, now, now);
    db.prepare(
      `INSERT INTO org_team_members (team_id, user_id, role, joined_at)
       VALUES (?, ?, 'owner', ?)`,
    ).run(id, input.createdBy, now);
    db.prepare(
      `INSERT INTO org_team_budgets (team_id, monthly_limit_cents, currency, updated_at)
       VALUES (?, NULL, 'CNY', ?)`,
    ).run(id, now);
  });
  tx.immediate();

  const team = getOrgTeam(id);
  if (!team) throw new Error("创建团队失败。");
  return team;
}

export function getOrgTeamBudget(teamId: string): {
  monthlyLimitCents: number | null;
  currency: string;
} {
  const row = db
    .prepare("SELECT monthly_limit_cents, currency FROM org_team_budgets WHERE team_id = ?")
    .get(teamId) as { monthly_limit_cents: number | null; currency: string } | undefined;
  return {
    monthlyLimitCents:
      row?.monthly_limit_cents === null || row?.monthly_limit_cents === undefined
        ? null
        : Number(row.monthly_limit_cents),
    currency: row?.currency ?? "CNY",
  };
}

export function setOrgTeamMonthlyLimit(teamId: string, cents: number | null): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO org_team_budgets (team_id, monthly_limit_cents, currency, updated_at)
     VALUES (?, ?, 'CNY', ?)
     ON CONFLICT(team_id) DO UPDATE SET
       monthly_limit_cents = excluded.monthly_limit_cents,
       updated_at = excluded.updated_at`,
  ).run(teamId, cents, now);
}

export function getOrgTeamMonthSpend(teamId: string): number {
  const since = monthStartIso();
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(l.amount_cents), 0) AS total
       FROM cost_ledger l
       JOIN org_team_members m ON m.user_id = l.user_id
       WHERE m.team_id = ? AND l.created_at >= ?`,
    )
    .get(teamId, since) as { total: number };
  return Number(row.total ?? 0);
}

export function createOrgTeamInvite(input: {
  teamId: string;
  inviteeUserId: string;
  role: Exclude<TeamRole, "owner">;
  invitedBy: string;
}): OrgTeamInvite {
  if (getMembershipForUser(input.inviteeUserId)) {
    throw new Error("对方已加入其他团队。");
  }
  const existing = db
    .prepare(
      `SELECT id FROM org_team_invites
       WHERE team_id = ? AND invitee_user_id = ? AND status = 'pending'`,
    )
    .get(input.teamId, input.inviteeUserId) as { id: string } | undefined;
  if (existing) throw new Error("已有待处理邀请。");

  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO org_team_invites (
       id, team_id, invitee_user_id, role, invited_by, status, created_at, decided_at
     ) VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL)`,
  ).run(id, input.teamId, input.inviteeUserId, input.role, input.invitedBy, now);

  const invite = listPendingInvitesForUser(input.inviteeUserId).find((item) => item.id === id);
  if (!invite) throw new Error("创建邀请失败。");
  return invite;
}

export function listPendingInvitesForUser(userId: string): OrgTeamInvite[] {
  const rows = db
    .prepare(
      `SELECT i.*, t.name AS team_name,
        inviter.display_name AS invited_by_name,
        invitee.username AS invitee_username,
        invitee.display_name AS invitee_display_name
       FROM org_team_invites i
       JOIN org_teams t ON t.id = i.team_id
       JOIN users inviter ON inviter.id = i.invited_by
       JOIN users invitee ON invitee.id = i.invitee_user_id
       WHERE i.invitee_user_id = ? AND i.status = 'pending'
       ORDER BY i.created_at DESC`,
    )
    .all(userId) as Array<Record<string, unknown>>;
  return rows.map(mapInvite);
}

export function listPendingInvitesForTeam(teamId: string): OrgTeamInvite[] {
  const rows = db
    .prepare(
      `SELECT i.*, t.name AS team_name,
        inviter.display_name AS invited_by_name,
        invitee.username AS invitee_username,
        invitee.display_name AS invitee_display_name
       FROM org_team_invites i
       JOIN org_teams t ON t.id = i.team_id
       JOIN users inviter ON inviter.id = i.invited_by
       JOIN users invitee ON invitee.id = i.invitee_user_id
       WHERE i.team_id = ? AND i.status = 'pending'
       ORDER BY i.created_at DESC`,
    )
    .all(teamId) as Array<Record<string, unknown>>;
  return rows.map(mapInvite);
}

function mapInvite(row: Record<string, unknown>): OrgTeamInvite {
  return {
    id: String(row.id),
    teamId: String(row.team_id),
    teamName: String(row.team_name),
    inviteeUserId: String(row.invitee_user_id),
    inviteeUsername: String(row.invitee_username),
    inviteeDisplayName: String(row.invitee_display_name),
    role: row.role as Exclude<TeamRole, "owner">,
    invitedBy: String(row.invited_by),
    invitedByName: String(row.invited_by_name),
    status: row.status as OrgTeamInvite["status"],
    createdAt: String(row.created_at),
  };
}

export function respondOrgTeamInvite(
  inviteId: string,
  userId: string,
  decision: "accepted" | "rejected",
): void {
  const invite = db
    .prepare("SELECT * FROM org_team_invites WHERE id = ? AND status = 'pending'")
    .get(inviteId) as Record<string, unknown> | undefined;
  if (!invite) throw new Error("邀请不存在或已处理。");
  if (String(invite.invitee_user_id) !== userId) throw new Error("无权处理该邀请。");

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    if (decision === "accepted") {
      if (getMembershipForUser(userId)) throw new Error("你已加入其他团队。");
      db.prepare(
        `INSERT INTO org_team_members (team_id, user_id, role, joined_at)
         VALUES (?, ?, ?, ?)`,
      ).run(String(invite.team_id), userId, String(invite.role), now);
    }
    db.prepare(`UPDATE org_team_invites SET status = ?, decided_at = ? WHERE id = ?`).run(
      decision,
      now,
      inviteId,
    );
  });
  tx.immediate();
}

export function removeOrgTeamMember(teamId: string, userId: string): void {
  const member = db
    .prepare("SELECT role FROM org_team_members WHERE team_id = ? AND user_id = ?")
    .get(teamId, userId) as { role: string } | undefined;
  if (!member) throw new Error("成员不在该团队中。");
  if (member.role === "owner") throw new Error("不能移除团队创建人。");
  db.prepare("DELETE FROM org_team_members WHERE team_id = ? AND user_id = ?").run(teamId, userId);
  db.prepare(
    `UPDATE org_team_invites SET status = 'cancelled', decided_at = ?
     WHERE team_id = ? AND invitee_user_id = ? AND status = 'pending'`,
  ).run(new Date().toISOString(), teamId, userId);
}

export function createRemovalRequest(input: {
  teamId: string;
  targetUserId: string;
  requestedBy: string;
}): OrgTeamRemovalRequest {
  if (input.targetUserId === input.requestedBy) {
    throw new Error("不能对自己发起移除申请。");
  }
  const target = db
    .prepare("SELECT role FROM org_team_members WHERE team_id = ? AND user_id = ?")
    .get(input.teamId, input.targetUserId) as { role: string } | undefined;
  if (!target) throw new Error("目标成员不在团队中。");
  if (target.role === "owner") throw new Error("不能申请移除团队创建人。");

  const pending = db
    .prepare(
      `SELECT id FROM org_team_removal_requests
       WHERE team_id = ? AND target_user_id = ? AND status = 'pending'`,
    )
    .get(input.teamId, input.targetUserId) as { id: string } | undefined;
  if (pending) throw new Error("已有待审批的移除申请。");

  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO org_team_removal_requests (
       id, team_id, target_user_id, requested_by, status, created_at, decided_at, decided_by
     ) VALUES (?, ?, ?, ?, 'pending', ?, NULL, NULL)`,
  ).run(id, input.teamId, input.targetUserId, input.requestedBy, now);

  const request = listPendingRemovalRequests(input.teamId).find((item) => item.id === id);
  if (!request) throw new Error("创建移除申请失败。");
  return request;
}

export function listPendingRemovalRequests(teamId: string): OrgTeamRemovalRequest[] {
  const rows = db
    .prepare(
      `SELECT r.*,
        tu.display_name AS target_display_name,
        tu.username AS target_username,
        ru.display_name AS requested_by_name
       FROM org_team_removal_requests r
       JOIN users tu ON tu.id = r.target_user_id
       JOIN users ru ON ru.id = r.requested_by
       WHERE r.team_id = ? AND r.status = 'pending'
       ORDER BY r.created_at DESC`,
    )
    .all(teamId) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: String(row.id),
    teamId: String(row.team_id),
    targetUserId: String(row.target_user_id),
    targetDisplayName: String(row.target_display_name),
    targetUsername: String(row.target_username),
    requestedBy: String(row.requested_by),
    requestedByName: String(row.requested_by_name),
    status: row.status as OrgTeamRemovalRequest["status"],
    createdAt: String(row.created_at),
  }));
}

export function decideRemovalRequest(
  requestId: string,
  decidedBy: string,
  decision: "approved" | "rejected",
): void {
  const row = db
    .prepare("SELECT * FROM org_team_removal_requests WHERE id = ? AND status = 'pending'")
    .get(requestId) as Record<string, unknown> | undefined;
  if (!row) throw new Error("申请不存在或已处理。");

  const membership = getMembershipForUser(decidedBy);
  if (!membership || membership.teamId !== String(row.team_id) || membership.role !== "owner") {
    throw new Error("仅团队创建人可审批移除申请。");
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE org_team_removal_requests
       SET status = ?, decided_at = ?, decided_by = ?
       WHERE id = ?`,
    ).run(decision, now, decidedBy, requestId);
    if (decision === "approved") {
      removeOrgTeamMember(String(row.team_id), String(row.target_user_id));
    }
  });
  tx.immediate();
}
