"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ErrorLogRecord } from "@/lib/types";
import { Check, Clock3, LoaderCircle, RefreshCw, Search, ShieldCheck, X } from "lucide-react";

export function ErrorLogsPanel({
  logs,
  loading,
  query,
  onQueryChange,
  onRefresh,
  onClear,
}: {
  logs: ErrorLogRecord[];
  loading: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const filtered = logs.filter((log) =>
    `${log.module} ${log.action} ${log.statusCode ?? ""} ${log.message}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const actionLabel = (action: string) =>
    ({
      "test-vendor-model": "模型连接测试",
      "test-vendor": "厂商鉴权测试",
      "fetch-vendor-models": "获取模型目录",
      "creative-pipeline": "AI 创作流程",
      "render-job": "视频渲染任务",
      "character-image": "角色参考图生成",
      "shot-image": "分镜关键帧生成",
      "save-vendor": "保存厂商配置",
      "save-video-provider": "保存 ComfyUI 配置",
    })[action] ?? action;
  const formatTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat("zh-CN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).format(date);
  };
  return (
    <section className="error-logs-panel">
      <div className="error-logs-toolbar">
        <div>
          <b>服务错误记录</b>
          <span>最多保留最近 500 条，仅保存脱敏后的错误摘要。</span>
        </div>
        <div>
          <Button variant="outline" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            刷新
          </Button>
          <Button variant="outline" onClick={onClear} disabled={!logs.length || loading}>
            <X size={14} />
            清空
          </Button>
        </div>
      </div>
      <Label className="error-log-search">
        <Search size={15} />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索模块、错误码或详情"
        />
        <span>{filtered.length} 条</span>
      </Label>
      {loading && !logs.length ? (
        <div className="error-log-empty">
          <LoaderCircle className="spin" size={18} />
          正在读取错误记录…
        </div>
      ) : filtered.length ? (
        <div className="error-log-list">
          {filtered.map((log) => (
            <article className="error-log-item" key={log.id}>
              <div className="error-log-item-head">
                <span className="error-log-mark">
                  <X size={13} />
                </span>
                <div>
                  <b>{log.module}</b>
                  <span>{actionLabel(log.action)}</span>
                </div>
                {log.statusCode && (
                  <i
                    className={
                      log.statusCode >= 500 ? "error-log-code server-error" : "error-log-code"
                    }
                  >
                    {log.statusCode}
                  </i>
                )}
                <time>
                  <Clock3 size={12} />
                  {formatTime(log.createdAt)}
                </time>
              </div>
              <p>{log.message}</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="error-log-empty">
          <div className="vendor-empty-icon">
            <Check size={20} />
          </div>
          <b>{query ? "没有匹配的错误记录" : "暂时没有错误记录"}</b>
          <span>
            {query
              ? "试试其他关键词或错误码。"
              : "模型连接、创作和渲染失败时，脱敏后的信息会显示在这里。"}
          </span>
        </div>
      )}
      <div className="privacy-note">
        <ShieldCheck size={15} />
        <span>
          日志不会记录 API Key、请求头或完整生成提示词；清空操作会立即删除当前保存的记录。
        </span>
      </div>
    </section>
  );
}
