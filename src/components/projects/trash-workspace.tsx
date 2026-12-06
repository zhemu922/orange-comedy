"use client";
import { Button } from "@/components/ui/button";

import { formatDate } from "@/lib/display-format";
import type { ProjectRecord } from "@/lib/types";
import { ArchiveRestore, ArrowLeft, Clock3, Trash2 } from "lucide-react";

function trashExpiryLabel(deletedAt: string | null) {
  if (!deletedAt) return "将在 7 天后自动清理";
  const remaining = Math.max(
    0,
    Math.ceil(
      (new Date(deletedAt).getTime() + 7 * 24 * 60 * 60 * 1000 - Date.now()) /
        (24 * 60 * 60 * 1000),
    ),
  );
  return remaining > 0 ? `还剩 ${remaining} 天自动删除` : "即将自动删除";
}

export function TrashWorkspace({
  projects,
  onRestore,
  onDelete,
  onBack,
}: {
  projects: ProjectRecord[];
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <div className="trash-workspace">
      <div className="trash-page-heading">
        <div>
          <div className="eyebrow">
            <Trash2 size={13} /> 项目管理
          </div>
          <h1>回收站</h1>
          <p>移入回收站的项目会保留 7 天，期间可以恢复；到期后会自动永久删除本地数据和生成素材。</p>
        </div>
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft size={15} /> 返回项目管理
        </Button>
      </div>
      <div className="trash-policy-card">
        <div className="trash-policy-icon">
          <Clock3 size={18} />
        </div>
        <div>
          <b>自动清理策略</b>
          <span>
            项目移入回收站后 7
            天自动删除。永久删除会同时清理该项目关联的剧本、角色、分镜、任务记录和本地生成文件。
          </span>
        </div>
        <span className="trash-policy-badge">7 天保留期</span>
      </div>
      <div className="trash-toolbar">
        <div>
          <b>已删除项目</b>
          <span>{projects.length} 个项目</span>
        </div>
        {projects.length > 0 && <small>请确认后再执行永久删除，删除后无法恢复</small>}
      </div>
      {projects.length ? (
        <div className="trash-project-list">
          {projects.map((project) => (
            <article className="trash-project-card" key={project.id}>
              <div className="trash-project-cover">
                <span className="project-cover-tag">{project.genre || "短剧项目"}</span>
                <b>{project.title}</b>
                <small>
                  {project.episodeCount} 集 · {project.aspectRatio}
                </small>
              </div>
              <div className="trash-project-info">
                <div className="trash-project-title">
                  <div>
                    <h2>{project.title}</h2>
                    <p>{project.storyBible?.logline || project.direction}</p>
                  </div>
                  <span className="trash-expiry">
                    <Clock3 size={13} /> {trashExpiryLabel(project.deletedAt)}
                  </span>
                </div>
                <div className="trash-project-meta">
                  <span>移入时间：{project.deletedAt ? formatDate(project.deletedAt) : "—"}</span>
                  <span>内容完整保留，可恢复继续创作</span>
                </div>
                <div className="trash-project-actions">
                  <Button variant="outline" size="sm" onClick={() => onRestore(project.id)}>
                    <ArchiveRestore size={14} /> 恢复项目
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => onDelete(project.id)}>
                    <Trash2 size={14} /> 永久删除
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="trash-empty">
          <div className="trash-empty-icon">
            <Trash2 size={23} />
          </div>
          <b>回收站是空的</b>
          <span>移入回收站的项目会在这里保留 7 天。你可以在项目管理中移入项目。</span>
          <Button variant="default" onClick={onBack}>
            <ArrowLeft size={14} /> 返回项目管理
          </Button>
        </div>
      )}
    </div>
  );
}
