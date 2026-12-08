import "server-only";

import {
  getProjectBudget,
  getRate,
  getTeamBudgetSnapshot,
  getUserMonthSpend,
  getUserMonthlyLimit,
  hasCostEntryForJob,
  recordCostLedger,
} from "./database-team";
import type { CostCategory, SessionUser } from "./team-types";

export type BudgetBlock = {
  ok: false;
  error: string;
  code: "TEAM_BUDGET_EXCEEDED" | "SEAT_BUDGET_EXCEEDED" | "PROJECT_BUDGET_EXCEEDED";
};

export type BudgetOk = { ok: true; estimateCents: number };

export type CostEstimateInput = {
  category: CostCategory;
  quantity: number;
  projectId?: string | null;
  provider?: string | null;
  model?: string | null;
  note?: string | null;
  jobId?: string | null;
};

function formatYuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

export function estimateCostCents(category: CostCategory, quantity: number): number {
  const rate = getRate(category);
  if (!rate) return 0;
  return Math.max(0, Math.round(quantity * rate.unitCostCents));
}

/** Hard-stop before enqueueing billable work. */
export function assertWithinBudget(
  user: SessionUser,
  input: CostEstimateInput,
): BudgetOk | BudgetBlock {
  const estimateCents = estimateCostCents(input.category, input.quantity);
  if (estimateCents <= 0) return { ok: true, estimateCents: 0 };

  const team = getTeamBudgetSnapshot();
  if (
    team.teamMonthlyLimitCents !== null &&
    team.teamSpentThisMonthCents + estimateCents > team.teamMonthlyLimitCents
  ) {
    return {
      ok: false,
      code: "TEAM_BUDGET_EXCEEDED",
      error: `团队本月预算不足（已用 ${formatYuan(team.teamSpentThisMonthCents)} / 上限 ${formatYuan(team.teamMonthlyLimitCents)}，本次约 ${formatYuan(estimateCents)}）。`,
    };
  }

  const seatLimit = getUserMonthlyLimit(user.id);
  if (seatLimit !== null) {
    const seatSpent = getUserMonthSpend(user.id);
    if (seatSpent + estimateCents > seatLimit) {
      return {
        ok: false,
        code: "SEAT_BUDGET_EXCEEDED",
        error: `你的席位本月额度不足（已用 ${formatYuan(seatSpent)} / 上限 ${formatYuan(seatLimit)}，本次约 ${formatYuan(estimateCents)}）。`,
      };
    }
  }

  if (input.projectId) {
    const project = getProjectBudget(input.projectId);
    if (project.limitCents !== null && project.spentCents + estimateCents > project.limitCents) {
      return {
        ok: false,
        code: "PROJECT_BUDGET_EXCEEDED",
        error: `项目预算不足（已用 ${formatYuan(project.spentCents)} / 上限 ${formatYuan(project.limitCents)}，本次约 ${formatYuan(estimateCents)}）。`,
      };
    }
  }

  return { ok: true, estimateCents };
}

export function chargeEstimatedCost(user: SessionUser, input: CostEstimateInput) {
  return chargeEstimatedCostForUser(user.id, input);
}

/** Record estimated media/text cost for a known user id (job completion path). */
export function chargeEstimatedCostForUser(userId: string, input: CostEstimateInput) {
  if (!userId.trim()) return null;
  const rate = getRate(input.category);
  if (!rate) return null;
  return recordCostLedger({
    userId,
    projectId: input.projectId,
    jobId: input.jobId,
    category: input.category,
    provider: input.provider,
    model: input.model,
    quantity: input.quantity,
    unit: rate.unit,
    unitCostCents: rate.unitCostCents,
    note: input.note ?? `预估入账 · ${rate.label}`,
  });
}

/** Default quantity assumptions when exact usage is unknown at enqueue time. */
export function defaultQuantityForJob(kind: string): { category: CostCategory; quantity: number } {
  if (kind === "creative") return { category: "text", quantity: 20 };
  if (kind === "character_image" || kind === "shot_image")
    return { category: "image", quantity: 1 };
  if (kind === "video_render" || kind === "render") return { category: "video", quantity: 5 };
  return { category: "other", quantity: 1 };
}

/** Sum storyboard durations; fall back to 5s per shot when duration is missing. */
export function estimateVideoSeconds(shots: ReadonlyArray<{ duration?: number | null }>): number {
  if (!shots.length) return 5;
  const total = shots.reduce((sum, shot) => {
    const duration = Number(shot.duration);
    if (Number.isFinite(duration) && duration > 0) return sum + duration;
    return sum + 5;
  }, 0);
  return Math.max(1, Math.round(total));
}

/**
 * Charge once per job after successful media generation.
 * Skips when billedUserId missing or this job already has a ledger row.
 */
export function chargeJobMediaCost(input: {
  jobId: string;
  billedUserId?: string | null;
  projectId: string;
  category: CostCategory;
  quantity: number;
  provider?: string | null;
  model?: string | null;
  note: string;
}) {
  const userId = typeof input.billedUserId === "string" ? input.billedUserId.trim() : "";
  if (!userId || !input.jobId || hasCostEntryForJob(input.jobId)) return null;
  if (input.quantity <= 0) return null;
  return chargeEstimatedCostForUser(userId, {
    category: input.category,
    quantity: input.quantity,
    projectId: input.projectId,
    jobId: input.jobId,
    provider: input.provider,
    model: input.model,
    note: input.note,
  });
}
