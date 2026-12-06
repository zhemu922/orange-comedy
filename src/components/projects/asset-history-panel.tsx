"use client";
import { Button } from "@/components/ui/button";

import { formatDate } from "@/lib/display-format";
import type { AssetRevisionRecord } from "@/lib/types";
import { ArchiveRestore, History as HistoryIcon } from "lucide-react";
import { useEffect, useState } from "react";

export function AssetHistoryPanel({
  assetId,
  title,
  onLoad,
  onRestore,
}: {
  assetId: string;
  title: string;
  onLoad: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestore: (id: string) => Promise<void>;
}) {
  const [revisions, setRevisions] = useState<AssetRevisionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState("");
  useEffect(() => {
    let cancelled = false;
    onLoad(assetId)
      .then((items) => {
        if (!cancelled) setRevisions(items);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "读取版本失败。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, onLoad]);
  async function restore(id: string) {
    if (!window.confirm("恢复到此版本？当前内容会先自动保存为一个新版本，可再次恢复。")) return;
    setRestoring(id);
    setError("");
    try {
      await onRestore(id);
      setRevisions(await onLoad(assetId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "恢复失败。");
    } finally {
      setRestoring("");
    }
  }
  return (
    <div className="asset-history-panel">
      <div className="asset-history-heading">
        <b>
          <HistoryIcon size={13} /> {title}
        </b>
        <span>最多保留最近 50 个已保存版本</span>
      </div>
      {loading ? (
        <small className="asset-history-empty">正在读取版本…</small>
      ) : error ? (
        <small className="revision-error">{error}</small>
      ) : revisions.length ? (
        <div className="asset-history-list">
          {revisions.map((revision) => (
            <article key={revision.id}>
              <div>
                <b>{revision.summary}</b>
                <time>{formatDate(revision.createdAt)}</time>
                <small>
                  {revision.assetType === "episode"
                    ? String(revision.payload.script ?? "").length + " 字符"
                    : "已保存内容快照"}
                </small>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void restore(revision.id)}
                disabled={Boolean(restoring)}
              >
                <ArchiveRestore size={12} /> {restoring === revision.id ? "恢复中…" : "恢复"}
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <small className="asset-history-empty">
          暂无历史版本。首次保存修改后，会自动保存修改前的内容。
        </small>
      )}
    </div>
  );
}
