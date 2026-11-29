"use client";

import { getCreativeCheckpoint } from "@/lib/creative-workflow";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDate, formatDuration, jobLabel } from "@/lib/display-format";
import type { JobRecord, ProjectBundle } from "@/lib/types";
import {
  AlertCircle,
  ArrowDownToLine,
  Clock3,
  Film,
  LoaderCircle,
  MessagesSquare,
  MoreHorizontal,
  RefreshCw,
  Trash2,
  Workflow,
} from "lucide-react";

export function ProjectWorkspaceHeader({
  bundle,
  latestJob,
  activeJob,
  activeJobId,
  busy,
  canResume,
  creativeJob,
  canRetryMedia,
  onRetryMedia,
  onReview,
  onStartDiscussion,
  onExport,
  onRegenerate,
  onResume,
  onMoveToTrash,
  onShowExecution,
}: {
  bundle: ProjectBundle;
  latestJob?: JobRecord;
  activeJob?: JobRecord;
  activeJobId: string;
  busy: string;
  canResume: boolean;
  creativeJob?: JobRecord;
  canRetryMedia: boolean;
  onRetryMedia: () => void;
  onReview: () => void;
  onStartDiscussion: () => void;
  onExport: () => void;
  onRegenerate: () => void;
  onResume: () => void;
  onMoveToTrash: () => void;
  onShowExecution: () => void;
}) {
  const progressJob = activeJob ?? latestJob;
  const checkpoint = getCreativeCheckpoint(creativeJob);

  return (
    <header className="project-overview-header">
      <div className="project-content-title-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-mark" />
            {bundle.generationMode === "ai" ? "AI 创作项目" : "Demo 项目"}
          </div>
          <h1>{bundle.title}</h1>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="default"
              variant="outline"
              className="project-actions-trigger"
              aria-label="项目操作"
            >
              <MoreHorizontal size={17} />
              <span>项目操作</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="project-actions-popover">
            <DropdownMenuItem onSelect={onStartDiscussion} disabled={Boolean(activeJobId)}>
              <MessagesSquare size={14} /> 新建项目讨论
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onExport} disabled={busy === "export"}>
              <ArrowDownToLine size={14} />
              {busy === "export" ? "导出中…" : "导出项目"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={onRegenerate}
              disabled={busy === "generation" || Boolean(activeJobId)}
            >
              <RefreshCw size={14} className={busy === "generation" ? "spin" : ""} />
              {busy === "generation" || (activeJobId && busy === "task")
                ? "创作中…"
                : "重新生成项目"}
            </DropdownMenuItem>
            <DropdownMenuItem
              className="is-destructive"
              onSelect={onMoveToTrash}
              disabled={Boolean(activeJobId)}
              title={activeJobId ? "任务运行中，完成后可移入回收站" : undefined}
            >
              <Trash2 size={14} />
              移入回收站
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="project-meta-row">
        <span>
          <Clock3 size={14} />
          更新于 {formatDate(bundle.updatedAt)}
        </span>
        <span>
          <Film size={14} />
          {bundle.episodeCount} 集 · 每集约 {formatDuration(bundle.targetDuration)}
        </span>
        <span>
          <span className="meta-dot" />
          {bundle.aspectRatio} {bundle.aspectRatio === "9:16" ? "竖屏" : "横屏"}
        </span>
        <span className={`status-chip status-${bundle.status}`}>
          {bundle.status === "generating"
            ? "创作进行中"
            : bundle.status === "failed"
              ? "上次生成失败"
              : bundle.status === "draft"
                ? checkpoint
                  ? "等待确认"
                  : "等待开始"
                : "创作资产已就绪"}
        </span>
      </div>
      {checkpoint && !activeJobId && (
        <section className="project-checkpoint-notice" aria-label="创作阶段确认">
          <div>
            <b>{checkpoint.title}</b>
            <p>{checkpoint.description}</p>
          </div>
          <div className="project-checkpoint-actions">
            <Button variant="outline" size="sm" onClick={onReview}>
              检查内容
            </Button>
            <Button size="sm" onClick={onResume} disabled={Boolean(busy)}>
              {checkpoint.action}
            </Button>
          </div>
        </section>
      )}
      {latestJob?.status === "failed" && (
        <section className="project-failure-notice" role="alert">
          <div className="project-failure-copy">
            <b>
              <AlertCircle size={15} />
              {latestJob.kind === "creative"
                ? "创作"
                : latestJob.kind === "video_render"
                  ? "视频"
                  : "图片"}
              任务在「{jobLabel(latestJob)}」阶段中断
            </b>
            <p>
              {latestJob.error ||
                "查看执行记录了解中断位置和详细错误。已有内容仍保留，可以继续编辑。"}
            </p>
          </div>
          <div>
            <Button variant="ghost" size="sm" onClick={onShowExecution}>
              <Workflow size={13} />
              查看记录
            </Button>
            {(latestJob.kind === "creative" || canRetryMedia) && (
              <Button
                variant="default"
                size="sm"
                onClick={
                  latestJob.kind !== "creative" ? onRetryMedia : canResume ? onResume : onRegenerate
                }
                disabled={Boolean(activeJobId) || Boolean(busy)}
              >
                <RefreshCw size={13} />
                {latestJob.kind !== "creative"
                  ? "重试此任务"
                  : canResume
                    ? "从中断处继续"
                    : "重新生成项目"}
              </Button>
            )}
          </div>
        </section>
      )}
      {(activeJobId || latestJob?.status === "running" || latestJob?.status === "queued") &&
        progressJob && <JobProgress job={progressJob} />}
    </header>
  );
}

function JobProgress({ job }: { job: JobRecord }) {
  const headline =
    job.status === "queued"
      ? "任务已排队"
      : job.kind === "creative"
        ? "正在生成创作资产"
        : job.kind === "video_render"
          ? "正在渲染视频"
          : "正在生成图像";

  return (
    <div className="job-banner" role="status">
      <div className="job-orb">
        <LoaderCircle size={17} className="spin" />
      </div>
      <div className="job-copy">
        <div>
          <b>{headline}</b>
          <span>
            {jobLabel(job)} · {job.events.at(-1)?.message || "正在准备"}
          </span>
        </div>
        <div className="progress-track">
          <i style={{ width: `${Math.max(job.progress, 4)}%` }} />
        </div>
      </div>
      <strong>{job.progress}%</strong>
    </div>
  );
}
