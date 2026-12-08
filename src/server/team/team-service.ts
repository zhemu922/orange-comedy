import "server-only";

import {
  createTeamAsset,
  createTeamMember,
  deleteTeamAsset,
  getCostDashboard,
  getTeamBudgetSnapshot,
  listCostLedger,
  listTeamAssets,
  listTeamMembers,
  removeTeamMember,
  setProjectBudget,
  setTeamMonthlyLimit,
  updateTeamMember,
  upsertRateCard,
} from "@/lib/database-team";
import type { CostCategory, SessionUser, TeamRole } from "@/lib/team-types";
import { TEAM_ROLE_RANK } from "@/lib/team-types";

function canManageTarget(actor: SessionUser, targetRole: TeamRole): boolean {
  if (actor.role === "owner") return targetRole !== "owner";
  if (actor.role === "admin") return TEAM_ROLE_RANK[targetRole] < TEAM_ROLE_RANK.admin;
  return false;
}

export function getTeamOverview() {
  return {
    members: listTeamMembers(),
    budget: getTeamBudgetSnapshot(),
    ledger: listCostLedger(50),
    assets: listTeamAssets(),
    costs: getCostDashboard({ limit: 20 }),
  };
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

export function inviteMember(
  actor: SessionUser,
  input: {
    username: string;
    displayName: string;
    password: string;
    role: Exclude<TeamRole, "owner">;
    monthlyLimitCents?: number | null;
  },
) {
  if (actor.role !== "owner" && actor.role !== "admin") {
    return { status: 403 as const, error: "无权邀请成员。" };
  }
  if (!canManageTarget(actor, input.role)) {
    return { status: 403 as const, error: "不能邀请不低于自己权限的角色。" };
  }
  try {
    return { status: 201 as const, member: createTeamMember(input) };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "邀请失败。",
    };
  }
}

export function patchMember(
  actor: SessionUser,
  userId: string,
  patch: {
    displayName?: string;
    role?: Exclude<TeamRole, "owner">;
    monthlyLimitCents?: number | null;
    password?: string;
  },
) {
  const target = listTeamMembers().find((member) => member.id === userId);
  if (!target) return { status: 404 as const, error: "成员不存在。" };
  if (actor.id !== userId && !canManageTarget(actor, target.role)) {
    return { status: 403 as const, error: "无权修改该成员。" };
  }
  if (patch.role && actor.id === userId) {
    return { status: 400 as const, error: "不能修改自己的角色。" };
  }
  if (patch.role && !canManageTarget(actor, patch.role)) {
    return { status: 403 as const, error: "不能提升到不低于自己的角色。" };
  }
  if (
    (patch.monthlyLimitCents !== undefined || patch.role !== undefined) &&
    actor.role !== "owner" &&
    actor.role !== "admin"
  ) {
    return { status: 403 as const, error: "无权调整角色或席位额度。" };
  }
  try {
    return { status: 200 as const, member: updateTeamMember(userId, patch) };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "更新失败。",
    };
  }
}

export function deactivateMember(actor: SessionUser, userId: string, transferToUserId?: string) {
  if (actor.role !== "owner" && actor.role !== "admin") {
    return { status: 403 as const, error: "无权移除成员。" };
  }
  const target = listTeamMembers().find((member) => member.id === userId);
  if (!target) return { status: 404 as const, error: "成员不存在。" };
  if (!canManageTarget(actor, target.role)) {
    return { status: 403 as const, error: "无权移除该成员。" };
  }
  const recipientId = transferToUserId || actor.id;
  try {
    removeTeamMember(userId, recipientId);
    return { status: 200 as const, ok: true as const, transferredTo: recipientId };
  } catch (error) {
    return {
      status: 400 as const,
      error: error instanceof Error ? error.message : "移除失败。",
    };
  }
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
  if (actor.role !== "owner" && actor.role !== "admin") {
    return { status: 403 as const, error: "无权管理预算。" };
  }
  if (input.teamMonthlyLimitCents !== undefined) {
    setTeamMonthlyLimit(input.teamMonthlyLimitCents);
  }
  if (input.projectId && input.projectLimitCents !== undefined) {
    setProjectBudget(input.projectId, input.projectLimitCents);
  }
  if (input.rate) {
    upsertRateCard(input.rate);
  }
  return { status: 200 as const, budget: getTeamBudgetSnapshot() };
}

export function publishTeamAsset(
  actor: SessionUser,
  input: { name: string; payload: Record<string, unknown> },
) {
  if (actor.role === "viewer") {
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
  const asset = listTeamAssets().find((item) => item.id === assetId);
  if (!asset) return { status: 404 as const, error: "资产不存在。" };
  if (asset.ownerUserId !== actor.id && actor.role !== "owner" && actor.role !== "admin") {
    return { status: 403 as const, error: "只能删除自己的团队资产，或由管理员删除。" };
  }
  deleteTeamAsset(assetId);
  return { status: 200 as const, ok: true as const };
}
