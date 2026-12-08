"use client";

import { Button } from "@/components/ui/button";
import type { CostDashboard, CostDashboardBucket, CostLedgerEntry } from "@/lib/team-types";
import { workspacePaths } from "@/lib/workspace-routes";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

function yuan(cents: number): string {
  return `¥${(cents / 100).toFixed(2)}`;
}

function monthBounds(now = new Date()): { from: string; to: string } {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { from: from.toISOString(), to: to.toISOString() };
}

function BarList({
  title,
  items,
  empty,
}: {
  title: string;
  items: CostDashboardBucket[];
  empty: string;
}) {
  const max = Math.max(...items.map((item) => item.amountCents), 1);
  return (
    <section className="team-settings-section">
      <h2>{title}</h2>
      {items.length === 0 ? (
        <p className="muted">{empty}</p>
      ) : (
        <ul className="cost-bar-list">
          {items.map((item) => (
            <li key={item.key || item.label} className="cost-bar-row">
              <div className="cost-bar-meta">
                <span>{item.label}</span>
                <span className="muted">
                  {yuan(item.amountCents)} · {item.entries} 笔
                </span>
              </div>
              <div className="cost-bar-track" aria-hidden="true">
                <div
                  className="cost-bar-fill"
                  style={{ width: `${Math.max(4, (item.amountCents / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CostDashboardPage() {
  const initial = useMemo(() => monthBounds(), []);
  const [from, setFrom] = useState(initial.from.slice(0, 10));
  const [toExclusive, setToExclusive] = useState(initial.to);
  const [data, setData] = useState<CostDashboard | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const toInputValue = toExclusive.slice(0, 10);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      from: new Date(`${from}T00:00:00.000Z`).toISOString(),
      to: toExclusive,
    });
    fetch(`/api/team/costs?${params.toString()}`)
      .then(async (response) => {
        const payload = (await response.json().catch(() => ({}))) as CostDashboard & {
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error || "加载成本看板失败。");
        if (!cancelled) {
          setError("");
          setData(payload);
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "加载成本看板失败。");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [from, toExclusive]);

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({
        from: new Date(`${from}T00:00:00.000Z`).toISOString(),
        to: toExclusive,
      });
      const response = await fetch(`/api/team/costs?${params.toString()}`);
      const payload = (await response.json().catch(() => ({}))) as CostDashboard & {
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "加载成本看板失败。");
      setData(payload);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "加载成本看板失败。");
    } finally {
      setBusy(false);
    }
  }

  function shiftMonth(delta: number) {
    const cursor = new Date(`${from}T00:00:00.000Z`);
    const next = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + delta, 1));
    const bounds = monthBounds(next);
    setFrom(bounds.from.slice(0, 10));
    setToExclusive(bounds.to);
  }

  return (
    <main className="team-settings-page cost-dashboard-page">
      <header className="team-settings-header">
        <h1>成本看板</h1>
        <p>
          按类别、项目、成员与日期汇总账本。文本按真实 token
          入账；图像按成功张数；视频按分镜时长秒数，在任务成功后记账。
        </p>
        <p>
          <Link className="cost-dashboard-link" href={workspacePaths.team}>
            返回团队与预算
          </Link>
        </p>
      </header>

      <section className="team-settings-section cost-dashboard-toolbar">
        <div className="cost-dashboard-filters">
          <label>
            起始日
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label>
            结束日（不含）
            <input
              type="date"
              value={toInputValue}
              onChange={(event) =>
                setToExclusive(new Date(`${event.target.value}T00:00:00.000Z`).toISOString())
              }
            />
          </label>
          <div className="cost-dashboard-actions">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => shiftMonth(-1)}>
              上月
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => shiftMonth(1)}>
              下月
            </Button>
            <Button type="button" disabled={busy} onClick={() => void refresh()}>
              刷新
            </Button>
          </div>
        </div>
      </section>

      {error ? (
        <div className="access-login-error" role="alert">
          {error}
        </div>
      ) : null}

      {!data ? (
        <p className="muted">{busy ? "正在加载成本看板…" : "暂无数据"}</p>
      ) : (
        <>
          <section className="team-settings-section">
            <h2>区间汇总</h2>
            <div className="cost-summary-grid">
              <article>
                <span className="muted">总成本</span>
                <strong>{yuan(data.totals.amountCents)}</strong>
              </article>
              <article>
                <span className="muted">入账笔数</span>
                <strong>{data.totals.entries}</strong>
              </article>
              <article>
                <span className="muted">真实 token</span>
                <strong>{data.totals.totalTokens.toLocaleString("zh-CN")}</strong>
              </article>
              <article>
                <span className="muted">提示 / 补全</span>
                <strong>
                  {data.totals.promptTokens.toLocaleString("zh-CN")} /{" "}
                  {data.totals.completionTokens.toLocaleString("zh-CN")}
                </strong>
              </article>
            </div>
          </section>

          <BarList title="按类别" items={data.byCategory} empty="本区间无分类支出。" />
          <BarList title="按项目" items={data.byProject} empty="本区间无项目支出。" />
          <BarList title="按成员" items={data.byMember} empty="本区间无成员支出。" />
          <BarList title="按日" items={data.byDay} empty="本区间无按日支出。" />

          <section className="team-settings-section">
            <h2>明细</h2>
            {data.recent.length === 0 ? (
              <p className="muted">本区间尚无入账。生成对话、图像或视频成功后会出现在这里。</p>
            ) : (
              <ul className="team-ledger-list">
                {data.recent.map((entry: CostLedgerEntry) => (
                  <li key={entry.id}>
                    {entry.createdAt.slice(0, 19).replace("T", " ")} · {entry.category} ·{" "}
                    {yuan(entry.amountCents)}
                    {entry.totalTokens
                      ? ` · token ${entry.totalTokens.toLocaleString("zh-CN")}`
                      : ` · ${entry.quantity} ${entry.unit}`}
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
