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

type TeamInvite = {
  id: string;
  teamId: string;
  teamName: string;
  inviteeUserId: string;
  inviteeUsername: string;
  inviteeDisplayName: string;
  role: string;
  invitedByName: string;
  createdAt: string;
};

type RemovalRequest = {
  id: string;
  targetUserId: string;
  targetDisplayName: string;
  targetUsername: string;
  requestedByName: string;
  createdAt: string;
};

type TeamOverview = {
  membership: { teamId: string; role: string; teamName: string } | null;
  team: { id: string; name: string } | null;
  members: TeamMember[];
  pendingInvites: TeamInvite[];
  outboundInvites: TeamInvite[];
  removalRequests: RemovalRequest[];
  budget: TeamBudgetSnapshot;
  ledger: CostLedgerEntry[];
  assets: TeamAsset[];
  costs?: CostDashboard | null;
  capabilities: {
    canCreateTeam: boolean;
    canInvite: boolean;
    canRemoveDirectly: boolean;
    canRequestRemoval: boolean;
    canApproveRemoval: boolean;
    canManageBudget: boolean;
  };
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
  const [teamName, setTeamName] = useState("");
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
    let cancelled = false;
    fetch("/api/team")
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as TeamOverview & {
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error || "加载团队失败。");
        if (cancelled) return;
        setData(payload);
        const nextBudget =
          payload.budget.teamMonthlyLimitCents === null
            ? ""
            : String(payload.budget.teamMonthlyLimitCents / 100);
        setBudgetSeed(nextBudget);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "加载团队失败。");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function createTeam(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: teamName }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        overview?: TeamOverview;
      };
      if (!response.ok) throw new Error(payload.error || "创建失败。");
      if (payload.overview) setData(payload.overview);
      else await reload();
      setTeamName("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "创建失败。");
    } finally {
      setBusy(false);
    }
  }

  async function inviteMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const username = String(fields.get("username") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, role }),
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

  async function respondInvite(inviteId: string, decision: "accepted" | "rejected") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "respond-invite", inviteId, decision }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        overview?: TeamOverview;
      };
      if (!response.ok) throw new Error(payload.error || "处理邀请失败。");
      if (payload.overview) setData(payload.overview);
      else await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "处理邀请失败。");
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(userId: string) {
    if (!confirm("确认移除该成员？")) return;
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

  async function requestRemoval(userId: string) {
    if (!confirm("向创建人提交移除申请？")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-removal", userId }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "提交失败。");
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "提交失败。");
    } finally {
      setBusy(false);
    }
  }

  async function decideRemoval(requestId: string, decision: "approved" | "rejected") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decide-removal", requestId, decision }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        overview?: TeamOverview;
      };
      if (!response.ok) throw new Error(payload.error || "审批失败。");
      if (payload.overview) setData(payload.overview);
      else await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "审批失败。");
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

  const caps = data.capabilities;

  return (
    <main className="team-settings-page">
      <header className="team-settings-header">
        <h1>团队与预算</h1>
        <p>
          个人账号默认不属于任何团队。创建团队后可邀请已注册用户；移除由创建人执行，管理员可提交移除申请。
        </p>
        {data.membership ? (
          <p>
            当前团队：<b>{data.membership.teamName}</b>
            <span className="muted"> · 我的角色 {data.membership.role}</span>
            {" · "}
            <Link className="cost-dashboard-link" href={workspacePaths.costs}>
              打开成本看板
            </Link>
          </p>
        ) : null}
      </header>

      {error ? (
        <div className="access-login-error" role="alert">
          {error}
        </div>
      ) : null}

      {data.pendingInvites.length > 0 ? (
        <section className="team-settings-section">
          <h2>待处理邀请</h2>
          {data.pendingInvites.map((invite) => (
            <article key={invite.id} className="team-member-card">
              <div>
                <b>{invite.teamName}</b>
                <p className="muted">
                  {invite.invitedByName} 邀请你加入，角色 {invite.role}
                </p>
              </div>
              <div className="team-member-actions">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void respondInvite(invite.id, "accepted")}
                >
                  接受
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void respondInvite(invite.id, "rejected")}
                >
                  拒绝
                </Button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {!data.membership ? (
        <section className="team-settings-section">
          <h2>尚未加入团队</h2>
          <p className="muted">你可以创建一个新团队，或等待其他团队创建人邀请你。</p>
          {caps.canCreateTeam ? (
            <form className="team-invite-form" onSubmit={(event) => void createTeam(event)}>
              <Label htmlFor="team-name">团队名称</Label>
              <Input
                id="team-name"
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                required
              />
              <Button type="submit" disabled={busy || !teamName.trim()}>
                创建团队
              </Button>
            </form>
          ) : null}
        </section>
      ) : (
        <>
          <section className="team-settings-section">
            <h2>本月成本</h2>
            <p>
              团队已用 {yuan(data.budget.teamSpentThisMonthCents)} / 上限{" "}
              {yuan(data.budget.teamMonthlyLimitCents)}
            </p>
            {caps.canManageBudget ? (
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
            ) : null}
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
                    <div className="team-member-actions">
                      {caps.canRemoveDirectly ? (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void removeMember(member.id)}
                        >
                          移除
                        </Button>
                      ) : null}
                      {caps.canRequestRemoval ? (
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void requestRemoval(member.id)}
                        >
                          申请移除
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              ))}
            </div>

            {caps.canInvite ? (
              <form className="team-invite-form" onSubmit={(event) => void inviteMember(event)}>
                <h3>邀请已注册用户</h3>
                <p className="muted">对方需先自助注册个人账号，再填写其用户名邀请。</p>
                <Label htmlFor="invite-username">用户名</Label>
                <Input id="invite-username" name="username" autoComplete="off" required />
                <Label htmlFor="invite-role">角色</Label>
                <select
                  id="invite-role"
                  className="team-role-select"
                  value={role}
                  onChange={(event) => setRole(event.target.value as typeof role)}
                >
                  <option value="admin">admin（可申请移除成员）</option>
                  <option value="editor">editor</option>
                  <option value="viewer">viewer</option>
                </select>
                <Button type="submit" disabled={busy}>
                  发送邀请
                </Button>
              </form>
            ) : null}

            {data.outboundInvites.length > 0 ? (
              <div className="team-outbound-invites">
                <h3>待对方接受</h3>
                <ul>
                  {data.outboundInvites.map((invite) => (
                    <li key={invite.id} className="muted">
                      {invite.inviteeDisplayName} @{invite.inviteeUsername} · 角色 {invite.role}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {caps.canApproveRemoval && data.removalRequests.length > 0 ? (
            <section className="team-settings-section">
              <h2>待审批移除申请</h2>
              {data.removalRequests.map((request) => (
                <article key={request.id} className="team-member-card">
                  <div>
                    <b>
                      {request.targetDisplayName}{" "}
                      <span className="muted">@{request.targetUsername}</span>
                    </b>
                    <p className="muted">{request.requestedByName} 申请移除</p>
                  </div>
                  <div className="team-member-actions">
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => void decideRemoval(request.id, "approved")}
                    >
                      同意移除
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void decideRemoval(request.id, "rejected")}
                    >
                      驳回
                    </Button>
                  </div>
                </article>
              ))}
            </section>
          ) : null}

          <section className="team-settings-section">
            <h2>团队资产库</h2>
            {data.assets.length === 0 ? (
              <p className="muted">暂无共享角色资产。</p>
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
              <p className="muted">尚无入账记录。</p>
            ) : (
              <ul className="team-ledger-list">
                {data.ledger.slice(0, 20).map((entry) => (
                  <li key={entry.id}>
                    {entry.createdAt.slice(0, 19).replace("T", " ")} · {entry.category} ·{" "}
                    {yuan(entry.amountCents)}
                    {entry.note ? ` · ${entry.note}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
