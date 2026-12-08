export type TeamRole = "owner" | "admin" | "editor" | "viewer";

export type TeamPermission =
  | "read"
  | "edit"
  | "generate"
  | "publish"
  | "manage_team"
  | "manage_budget";

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: TeamRole;
  active: boolean;
};

export type TeamMember = SessionUser & {
  monthlyLimitCents: number | null;
  spentThisMonthCents: number;
  createdAt: string;
  updatedAt: string;
};

export type CostCategory = "text" | "image" | "video" | "other";

export type CostRateCardEntry = {
  id: string;
  category: CostCategory;
  unit: string;
  unitCostCents: number;
  label: string;
  updatedAt: string;
};

export type CostLedgerEntry = {
  id: string;
  userId: string;
  projectId: string | null;
  jobId: string | null;
  category: CostCategory;
  provider: string | null;
  model: string | null;
  quantity: number;
  unit: string;
  unitCostCents: number;
  amountCents: number;
  note: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  createdAt: string;
};

export type TeamBudgetSnapshot = {
  teamMonthlyLimitCents: number | null;
  teamSpentThisMonthCents: number;
  currency: string;
  rates: CostRateCardEntry[];
};

export type CostDashboardBucket = {
  key: string;
  label: string;
  amountCents: number;
  entries: number;
  quantity: number;
};

export type CostDashboard = {
  range: { from: string; to: string };
  totals: {
    amountCents: number;
    entries: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  byCategory: CostDashboardBucket[];
  byDay: CostDashboardBucket[];
  byProject: CostDashboardBucket[];
  byMember: CostDashboardBucket[];
  recent: CostLedgerEntry[];
};

export type TeamAssetKind = "character";

export type TeamAsset = {
  id: string;
  kind: TeamAssetKind;
  name: string;
  payload: Record<string, unknown>;
  ownerUserId: string;
  createdAt: string;
  updatedAt: string;
};

export const TEAM_ROLE_RANK: Record<TeamRole, number> = {
  viewer: 1,
  editor: 2,
  admin: 3,
  owner: 4,
};

export const TEAM_ROLE_PERMISSIONS: Record<TeamRole, ReadonlySet<TeamPermission>> = {
  viewer: new Set(["read"]),
  editor: new Set(["read", "edit", "generate"]),
  admin: new Set(["read", "edit", "generate", "publish", "manage_team", "manage_budget"]),
  owner: new Set(["read", "edit", "generate", "publish", "manage_team", "manage_budget"]),
};

export function roleHasPermission(role: TeamRole, permission: TeamPermission): boolean {
  return TEAM_ROLE_PERMISSIONS[role].has(permission);
}
