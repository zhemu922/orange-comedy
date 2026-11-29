"use client";
import { api } from "@/components/client-api";
import { ErrorLogsPanel } from "@/components/settings/error-logs-panel";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import type { ErrorLogRecord } from "@/lib/types";
import { useCallback, useEffect, useState } from "react";
export function ErrorLogsPage() {
  const { setError, setNotice } = useWorkspace();
  const [logs, setLogs] = useState<ErrorLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const refresh = useCallback(async () => {
    try {
      const result = await api<{ logs: ErrorLogRecord[] }>("/api/errors");
      setLogs(result.logs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "日志读取失败");
    } finally {
      setLoading(false);
    }
  }, [setError]);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ logs: ErrorLogRecord[] }>("/api/errors", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setLogs(result.logs);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setError(error instanceof Error ? error.message : "日志读取失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [setError]);
  async function clear() {
    if (!window.confirm("清空全部错误日志？此操作无法撤销。")) return;
    try {
      await api("/api/errors", { method: "DELETE" });
      await refresh();
      setNotice("错误日志已清空。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "日志清空失败");
    }
  }
  return (
    <div className="module-view">
      <section className="model-settings-page model-settings-embedded">
        <div className="model-settings-main">
          <div className="model-page-content">
            <div className="model-page-title-row">
              <div>
                <h1>错误日志</h1>
                <p>查看模型连接与生成任务的失败记录；密钥等凭据会在保存前隐藏。</p>
              </div>
            </div>
            <ErrorLogsPanel
              logs={logs}
              loading={loading}
              query={query}
              onQueryChange={setQuery}
              onRefresh={() => void refresh()}
              onClear={() => void clear()}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
