"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  CostDashboard,
  CostLedgerEntry,
  TeamAsset,
  TeamBudgetSnapshot,
  TeamMember,
} from "@/lib/team-types";
import { workspacePaths } from "@/lib/workspace-routes";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";

type TeamOverview = {
  members: TeamMember[];
  budget: TeamBudgetSnapshot;
  ledger: CostLedgerEntry[];
  assets: TeamAsset[];
  costs?: CostDashboard;
};

function yuan(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "不限";
  return `¥${(cents / 100).toFixed(2)}`;
}

export function TeamSettingsPage() {
  const [data, setData] = useState<TeamOverview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<"admin" | "editor" | "viewer">("editor");
  const [budgetSeed, setBudgetSeed] = useState("");
  const inviteFormRef = useRef<HTMLFormElement>(null);
  const budgetInputRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    const response = await fetch("/api/team");
    const payload = (await response.json().catch(() => ({}))) as TeamOverview & { error?: string };
    if (!response.ok) throw new Error(payload.error || "加载团队失败。");
    setData(payload);
    const nextBudget =
      payload.budget.teamMonthlyLimitCents === null
        ? ""
        : String(payload.budget.teamMonthlyLimitCents / 100);
    setBudgetSeed(nextBudget);
    if (budgetInputRef.current) budgetInputRef.current.value = nextBudget;
  }, []);

  useEffect(() => {
    reload().catch((reason) =>
      setError(reason instanceof Error ? reason.message : "加载团队失败。"),
    );
  }, [reload]);

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const username = String(fields.get("username") ?? "").trim();
    const displayName = String(fields.get("displayName") ?? "").trim();
    const password = String(fields.get("password") ?? "");
    const seatLimitYuan = String(fields.get("seatLimitYuan") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          displayName: displayName || username,
          password,
          role,
          monthlyLimitCents: seatLimitYuan ? Math.round(Number(seatLimitYuan) * 100) : null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "邀请失败。");
      form.reset();
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "邀请失败。");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId: string) {
    if (!confirm("确认移除该成员？其项目与团队资产将移交给你。")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "移除失败。");
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "移除失败。");
    } finally {
      setBusy(false);
    }
  }

  async function saveTeamBudget() {
    const teamLimitYuan = budgetInputRef.current?.value.trim() ?? "";
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/budget", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamMonthlyLimitCents: teamLimitYuan ? Math.round(Number(teamLimitYuan) * 100) : null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "保存预算失败。");
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存预算失败。");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <main className="team-settings-page">
        <p className="muted">{error || "正在加载团队…"}</p>
      </main>
    );
  }

  return (
    <main className="team-settings-page">
      <header className="team-settings-header">
        <h1>团队与预算</h1>
        <p>对齐可采购最小集：成员角色、共享成本账本、席位月额度、团队资产库。不做画布实时协同。</p>
        <p>
          <Link className="cost-dashboard-link" href={workspacePaths.costs}>
            打开成本看板
          </Link>
          {data.costs ? (
            <span className="muted">
              {" "}
              · 本月已汇总 {yuan(data.costs.totals.amountCents)} / {data.costs.totals.entries} 笔
            </span>
          ) : null}
        </p>
      </header>

      {error ? (
        <div className="access-login-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="team-settings-section">
        <h2>本月成本</h2>
        <p>
          团队已用 {yuan(data.budget.teamSpentThisMonthCents)} / 上限{" "}
          {yuan(data.budget.teamMonthlyLimitCents)}
        </p>
        <div className="team-settings-form-row">
          <Label htmlFor="team-limit">团队月预算（元，留空=不限）</Label>
          <Input
            id="team-limit"
            ref={budgetInputRef}
            name="teamLimitYuan"
            defaultValue={budgetSeed}
            inputMode="decimal"
          />
          <Button type="button" disabled={busy} onClick={() => void saveTeamBudget()}>
            保存预算
          </Button>
        </div>
        <ul className="team-rate-list">
          {data.budget.rates.map((rate) => (
            <li key={rate.id}>
              {rate.label}：{yuan(rate.unitCostCents)} / {rate.unit}
            </li>
          ))}
        </ul>
      </section>

      <section className="team-settings-section">
        <h2>成员</h2>
        <div className="team-member-list">
          {data.members.map((member) => (
            <article key={member.id} className="team-member-card">
              <div>
                <b>
                  {member.displayName} <span className="muted">@{member.username}</span>
                </b>
                <p>
                  {member.role} · 席位 {yuan(member.spentThisMonthCents)} /{" "}
                  {yuan(member.monthlyLimitCents)}
                </p>
              </div>
              {member.role !== "owner" ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void removeMember(member.id)}
                >
                  移除并移交
                </Button>
              ) : null}
            </article>
          ))}
        </div>

        <form
          ref={inviteFormRef}
          className="team-invite-form"
          onSubmit={(event) => void inviteMember(event)}
        >
          <h3>邀请成员</h3>
          <Label htmlFor="invite-username">用户名</Label>
          <Input id="invite-username" name="username" autoComplete="off" />
          <Label htmlFor="invite-display">显示名</Label>
          <Input id="invite-display" name="displayName" autoComplete="off" />
          <Label htmlFor="invite-password">初始密码</Label>
          <Input id="invite-password" name="password" type="password" autoComplete="new-password" />
          <Label htmlFor="invite-role">角色</Label>
          <select
            id="invite-role"
            className="team-role-select"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
          >
            <option value="admin">admin</option>
            <option value="editor">editor</option>
            <option value="viewer">viewer</option>
          </select>
          <Label htmlFor="invite-seat">席位月额度（元，留空=不限）</Label>
          <Input id="invite-seat" name="seatLimitYuan" inputMode="decimal" />
          <Button type="submit" disabled={busy}>
            邀请
          </Button>
        </form>
      </section>

      <section className="team-settings-section">
        <h2>团队资产库</h2>
        {data.assets.length === 0 ? (
          <p className="muted">暂无共享角色资产。可在 API `/api/team/assets` 发布角色快照。</p>
        ) : (
          <ul className="team-asset-list">
            {data.assets.map((asset) => (
              <li key={asset.id}>
                {asset.name} <span className="muted">({asset.kind})</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="team-settings-section">
        <h2>最近账本</h2>
        {data.ledger.length === 0 ? (
          <p className="muted">
            尚无入账记录。对话/字段修订/创作流水线按真实 token
            入账；图像在成功出图后按张入账；视频在成功后按分镜时长秒数入账。
          </p>
        ) : (
          <ul className="team-ledger-list">
            {data.ledger.slice(0, 20).map((entry) => (
              <li key={entry.id}>
                {entry.createdAt.slice(0, 19).replace("T", " ")} · {entry.category} ·{" "}
                {yuan(entry.amountCents)}
                {entry.totalTokens
                  ? ` · token ${entry.totalTokens.toLocaleString("zh-CN")}（提示 ${Number(entry.promptTokens ?? 0).toLocaleString("zh-CN")} / 补全 ${Number(entry.completionTokens ?? 0).toLocaleString("zh-CN")}）`
                  : ""}
                {entry.note ? ` · ${entry.note}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
