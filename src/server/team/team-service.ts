import "server-only";

import { findUserIdByUsername, getUserAccountById } from "@/lib/database-auth";
import {
  createOrgTeam,
  createOrgTeamInvite,
  createRemovalRequest,
  decideRemovalRequest,
  getMembershipForUser,
  getOrgTeam,
  getOrgTeamBudget,
  getOrgTeamMonthSpend,
  listOrgTeamMembers,
  listPendingInvitesForTeam,
  listPendingInvitesForUser,
  listPendingRemovalRequests,
  removeOrgTeamMember,
  respondOrgTeamInvite,
  setOrgTeamMonthlyLimit,
} from "@/lib/database-org-teams";
import {
  createTeamAsset,
  deleteTeamAsset,
  getCostDashboard,
  listCostLedger,
  listRateCard,
  listTeamAssets,
  setProjectBudget,
  upsertRateCard,
} from "@/lib/database-team";
import type { CostCategory, SessionUser, TeamRole } from "@/lib/team-types";
import { TEAM_ROLE_RANK } from "@/lib/team-types";

function teamCanManage(actorRole: TeamRole, targetRole: TeamRole): boolean {
  if (actorRole === "owner") return targetRole !== "owner";
  if (actorRole === "admin") return TEAM_ROLE_RANK[targetRole] < TEAM_ROLE_RANK.admin;
  return false;
}

export function getTeamOverview(actor: SessionUser) {
  const membership = getMembershipForUser(actor.id);
  const pendingInvites = listPendingInvitesForUser(actor.id);

  if (!membership) {
    return {
      membership: null as null,
      team: null,
      members: [],
      pendingInvites,
      outboundInvites: [],
      removalRequests: [],
      budget: {
        teamMonthlyLimitCents: null,
        teamSpentThisMonthCents: 0,
        currency: "CNY",
        rates: listRateCard(),
      },
      ledger: [],
      assets: [],
      costs: null,
      capabilities: {
        canCreateTeam: true,
        canInvite: false,
        canRemoveDirectly: false,
        canRequestRemoval: false,
        canApproveRemoval: false,
        canManageBudget: false,
      },
    };
  }

  const team = getOrgTeam(membership.teamId);
  const budgetRow = getOrgTeamBudget(membership.teamId);
  const isOwner = membership.role === "owner";
  const isAdmin = membership.role === "admin";

  return {
    membership,
    team,
    members: listOrgTeamMembers(membership.teamId),
    pendingInvites,
    outboundInvites: isOwner || isAdmin ? listPendingInvitesForTeam(membership.teamId) : [],
    removalRequests: isOwner || isAdmin ? listPendingRemovalRequests(membership.teamId) : [],
    budget: {
      teamMonthlyLimitCents: budgetRow.monthlyLimitCents,
      teamSpentThisMonthCents: getOrgTeamMonthSpend(membership.teamId),
      currency: budgetRow.currency,
      rates: listRateCard(),
    },
    ledger: listCostLedger(50),
    assets: listTeamAssets(),
    costs: getCostDashboard({ limit: 20 }),
    capabilities: {
      canCreateTeam: false,
      canInvite: isOwner || isAdmin,
      canRemoveDirectly: isOwner,
      canRequestRemoval: isAdmin,
      canApproveRemoval: isOwner,
      canManageBudget: isOwner || isAdmin,
    },
  };
}

export function createTeamForUser(actor: SessionUser, name: string) {
  try {
    const team = createOrgTeam({ name, createdBy: actor.id });
    return { status: 201 as const, team, overview: getTeamOverview(actor) };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "创建团队失败。",
    };
  }
}

export function inviteExistingMember(
  actor: SessionUser,
  input: { username: string; role: Exclude<TeamRole, "owner"> },
) {
  const membership = getMembershipForUser(actor.id);
  if (!membership) return { status: 400 as const, error: "请先创建或加入团队。" };
  if (membership.role !== "owner" && membership.role !== "admin") {
    return { status: 403 as const, error: "无权邀请成员。" };
  }
  if (!teamCanManage(membership.role, input.role)) {
    return { status: 403 as const, error: "不能邀请不低于自己权限的角色。" };
  }

  const inviteeId = findUserIdByUsername(input.username);
  if (!inviteeId) return { status: 404 as const, error: "用户不存在，请先让对方自助注册。" };
  if (inviteeId === actor.id) return { status: 400 as const, error: "不能邀请自己。" };

  const account = getUserAccountById(inviteeId);
  if (!account?.active) return { status: 400 as const, error: "该账号不可用。" };

  try {
    const invite = createOrgTeamInvite({
      teamId: membership.teamId,
      inviteeUserId: inviteeId,
      role: input.role,
      invitedBy: actor.id,
    });
    return { status: 201 as const, invite };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "邀请失败。",
    };
  }
}

export function respondToInvite(
  actor: SessionUser,
  inviteId: string,
  decision: "accepted" | "rejected",
) {
  try {
    respondOrgTeamInvite(inviteId, actor.id, decision);
    return { status: 200 as const, overview: getTeamOverview(actor) };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "处理邀请失败。",
    };
  }
}

export function removeMemberDirectly(actor: SessionUser, userId: string) {
  const membership = getMembershipForUser(actor.id);
  if (!membership || membership.role !== "owner") {
    return { status: 403 as const, error: "仅团队创建人可直接移除成员。" };
  }
  if (userId === actor.id) return { status: 400 as const, error: "不能移除自己。" };

  const target = listOrgTeamMembers(membership.teamId).find((member) => member.id === userId);
  if (!target) return { status: 404 as const, error: "成员不存在。" };
  if (target.role === "owner") return { status: 400 as const, error: "不能移除创建人。" };

  try {
    removeOrgTeamMember(membership.teamId, userId);
    return { status: 200 as const, ok: true as const };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "移除失败。",
    };
  }
}

export function requestMemberRemoval(actor: SessionUser, userId: string) {
  const membership = getMembershipForUser(actor.id);
  if (!membership || membership.role !== "admin") {
    return { status: 403 as const, error: "仅团队管理员可提交移除申请。" };
  }
  const target = listOrgTeamMembers(membership.teamId).find((member) => member.id === userId);
  if (!target) return { status: 404 as const, error: "成员不存在。" };
  if (!teamCanManage(membership.role, target.role)) {
    return { status: 403 as const, error: "无权申请移除该成员。" };
  }
  try {
    const request = createRemovalRequest({
      teamId: membership.teamId,
      targetUserId: userId,
      requestedBy: actor.id,
    });
    return { status: 201 as const, request };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "提交申请失败。",
    };
  }
}

export function decideMemberRemoval(
  actor: SessionUser,
  requestId: string,
  decision: "approved" | "rejected",
) {
  try {
    decideRemovalRequest(requestId, actor.id, decision);
    return { status: 200 as const, overview: getTeamOverview(actor) };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "审批失败。",
    };
  }
}

export function getTeamCostDashboard(input?: {
  from?: string | null;
  to?: string | null;
  projectId?: string | null;
}) {
  return getCostDashboard({
    from: input?.from,
    to: input?.to,
    projectId: input?.projectId,
    limit: 80,
  });
}

export function saveTeamBudget(
  actor: SessionUser,
  input: {
    teamMonthlyLimitCents?: number | null;
    projectId?: string;
    projectLimitCents?: number | null;
    rate?: { category: CostCategory; unit: string; unitCostCents: number; label: string };
  },
) {
  const membership = getMembershipForUser(actor.id);
  if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
    return { status: 403 as const, error: "无权管理预算。" };
  }
  if (input.teamMonthlyLimitCents !== undefined) {
    setOrgTeamMonthlyLimit(membership.teamId, input.teamMonthlyLimitCents);
  }
  if (input.projectId && input.projectLimitCents !== undefined) {
    setProjectBudget(input.projectId, input.projectLimitCents);
  }
  if (input.rate) {
    upsertRateCard(input.rate);
  }
  const budgetRow = getOrgTeamBudget(membership.teamId);
  return {
    status: 200 as const,
    budget: {
      teamMonthlyLimitCents: budgetRow.monthlyLimitCents,
      teamSpentThisMonthCents: getOrgTeamMonthSpend(membership.teamId),
      currency: budgetRow.currency,
      rates: listRateCard(),
    },
  };
}

export function publishTeamAsset(
  actor: SessionUser,
  input: { name: string; payload: Record<string, unknown> },
) {
  const membership = getMembershipForUser(actor.id);
  if (!membership) return { status: 403 as const, error: "请先加入团队。" };
  if (membership.role === "viewer") {
    return { status: 403 as const, error: "观察者不能发布团队资产。" };
  }
  const asset = createTeamAsset({
    kind: "character",
    name: input.name,
    payload: input.payload,
    ownerUserId: actor.id,
  });
  return { status: 201 as const, asset };
}

export function removeTeamAsset(actor: SessionUser, assetId: string) {
  const membership = getMembershipForUser(actor.id);
  if (!membership) return { status: 403 as const, error: "请先加入团队。" };
  const asset = listTeamAssets().find((item) => item.id === assetId);
  if (!asset) return { status: 404 as const, error: "资产不存在。" };
  if (
    asset.ownerUserId !== actor.id &&
    membership.role !== "owner" &&
    membership.role !== "admin"
  ) {
    return { status: 403 as const, error: "只能删除自己的团队资产，或由管理员删除。" };
  }
  deleteTeamAsset(assetId);
  return { status: 200 as const, ok: true as const };
}
