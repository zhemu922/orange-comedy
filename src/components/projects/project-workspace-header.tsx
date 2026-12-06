"use client";

import { getCreativeCheckpoint, getCreativeFailureEpisodeNumber } from "@/lib/creative-workflow";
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
  MessagesSquare,
  MoreHorizontal,
  RefreshCw,
  Trash2,
  Workflow,
} from "lucide-react";

export function ProjectWorkspaceHeader({
  bundle,
  latestJob,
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
  onAdjustStoryboard,
  onMoveToTrash,
  onShowExecution,
}: {
  bundle: ProjectBundle;
  latestJob?: JobRecord;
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
  onAdjustStoryboard: (episodeNumber: number) => void;
  onMoveToTrash: () => void;
  onShowExecution: () => void;
}) {
  const checkpoint = getCreativeCheckpoint(creativeJob);
  const storyboardRecoveryAvailable =
    latestJob?.kind === "creative" &&
    /未完成分镜片段|分镜累计|已保存分镜为|对应片段已全部生成/.test(latestJob.error ?? "");
  const recoveryEpisodeNumber = getCreativeFailureEpisodeNumber(latestJob, bundle.jobs);
  const recoveryEpisode = bundle.episodes.find(
    (episode) => episode.number === recoveryEpisodeNumber,
  );
  const recoveryDuration = recoveryEpisode
    ? bundle.shots
        .filter((shot) => shot.episodeId === recoveryEpisode.id)
        .reduce((total, shot) => total + shot.duration, 0)
    : null;
  const failureDescription =
    storyboardRecoveryAvailable &&
    recoveryEpisode &&
    recoveryDuration !== null &&
    recoveryDuration <= bundle.targetDuration
      ? `已保存第 ${recoveryEpisode.number} 集分镜当前为 ${recoveryDuration}/${bundle.targetDuration} 秒，未超过单集上限。可以直接点击“从中断处继续”；也可以点击“查看分镜处理建议”定位到本集。`
      : latestJob?.error || "查看执行记录了解中断位置和详细错误。已有内容仍保留，可以继续编辑。";

  return (
    <header className="project-overview-header">
      <div className="project-content-title-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-mark" aria-hidden="true" />
            <span>{bundle.generationMode === "ai" ? "AI 创作项目" : "Demo 项目"}</span>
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
            <DropdownMenuItem onSelect={onStartDiscussion}>
              <MessagesSquare size={14} /> 项目对话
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
            <p>{failureDescription}</p>
          </div>
          <div className="project-failure-actions">
            <Button variant="ghost" size="sm" onClick={onShowExecution}>
              <Workflow size={13} />
              查看记录
            </Button>
            {storyboardRecoveryAvailable && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onAdjustStoryboard(recoveryEpisodeNumber ?? 1)}
              >
                查看分镜处理建议
              </Button>
            )}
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
    </header>
  );
}
