"use client";

import type { CreationPresetId } from "@/components/creation/creation-presets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { formatDate, formatDuration } from "@/lib/display-format";
import type { ProjectRecord, ProjectStatus } from "@/lib/types";
import { ArchiveRestore, ArrowRight, FolderOpen, Plus, Search, Trash2, X } from "lucide-react";

import type { HomeFilter } from "@/components/projects/project-types";
export function ProjectHome({
  projects,
  allProjects,
  query,
  filter,
  trash,
  onQueryChange,
  onFilterChange,
  onNew,
  onSelect,
  onTrash,
  onRestore,
}: {
  projects: ProjectRecord[];
  allProjects: ProjectRecord[];
  query: string;
  filter: HomeFilter;
  trash: boolean;
  onQueryChange: (value: string) => void;
  onFilterChange: (value: HomeFilter) => void;
  onNew: (preset?: CreationPresetId) => void;
  onSelect: (project: ProjectRecord) => void;
  onTrash: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const filters: Array<{ id: HomeFilter; label: string }> = [
    { id: "all", label: "全部" },
    { id: "generating", label: "生成中" },
    { id: "ready", label: "已就绪" },
    { id: "draft", label: "草稿" },
    { id: "failed", label: "需处理" },
  ];
  const statusLabel: Record<ProjectStatus, string> = {
    draft: "草稿",
    generating: "生成中",
    ready: "已就绪",
    failed: "需处理",
  };
  const counts: Record<HomeFilter, number> = {
    all: allProjects.length,
    generating: 0,
    ready: 0,
    draft: 0,
    failed: 0,
  };
  allProjects.forEach((project) => {
    counts[project.status] += 1;
  });
  return (
    <div className="project-home">
      <div className="project-home-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-mark" /> 项目管理
          </div>
          <h1>{trash ? "项目回收站" : "项目管理"}</h1>
          <p>
            {trash
              ? "移入回收站的项目仍保留全部内容，可以恢复到项目列表。"
              : "查看项目进度并打开项目继续创作；新的故事请从创作会话开始。"}
          </p>
        </div>
        <div className="heading-actions">
          {trash ? (
            <span className="small-chip">项目已移入回收站</span>
          ) : (
            <Button variant="default" onClick={() => onNew()}>
              <Plus size={16} /> 新建创作会话
            </Button>
          )}
        </div>
      </div>
      {!trash && (
        <>
          <div className="project-stats">
            <article>
              <span>全部项目</span>
              <b>{allProjects.length}</b>
              <small>本地保存</small>
            </article>
            <article>
              <span>进行中</span>
              <b>{counts.generating}</b>
              <small>任务运行中</small>
            </article>
            <article>
              <span>已就绪</span>
              <b>{counts.ready}</b>
              <small>可继续编辑或导出</small>
            </article>
            <article>
              <span>需要处理</span>
              <b>{counts.failed + counts.draft}</b>
              <small>草稿或失败项目</small>
            </article>
          </div>
          <div className="project-toolbar">
            <Label className="project-search">
              <Search size={16} />
              <Input
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="搜索项目名称、题材或故事方向"
                aria-label="搜索项目"
              />
              {query && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => onQueryChange("")}
                  aria-label="清除搜索"
                >
                  <X size={14} />
                </Button>
              )}
            </Label>
            <div className="project-filters" aria-label="按项目状态筛选">
              {filters.map((item) => (
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  key={item.id}
                  className={filter === item.id ? "project-filter selected" : "project-filter"}
                  onClick={() => onFilterChange(item.id)}
                >
                  {item.label}
                  <span>{counts[item.id]}</span>
                </Button>
              ))}
            </div>
          </div>
        </>
      )}
      <div className="project-results-head">
        <h2>
          {trash
            ? "已移入回收站"
            : filter === "all"
              ? "所有项目"
              : filters.find((item) => item.id === filter)?.label}
        </h2>
        <span>{projects.length} 个项目</span>
      </div>
      {projects.length ? (
        <div className="project-card-grid">
          {projects.map((project, index) => (
            <article className="project-home-card" key={project.id}>
              <Button
                className="project-home-open"
                onClick={() => !trash && onSelect(project)}
                disabled={trash}
                aria-label={trash ? `${project.title}，已在回收站` : `打开项目 ${project.title}`}
              >
                <span className={`project-cover project-cover-${index % 4}`}>
                  <span className="project-cover-grain" />
                  <span className="project-cover-tag">{project.genre || "短剧项目"}</span>
                  <span className="project-cover-title">{project.title}</span>
                  <span className="project-cover-meta">
                    {project.aspectRatio} · {project.episodeCount} 集
                  </span>
                </span>
                <span className="project-card-body">
                  <span className="project-card-status">
                    <i className={`project-status-dot status-dot-${project.status}`} />
                    {trash ? "已移入回收站" : statusLabel[project.status]}
                    <small>{formatDate(project.updatedAt)}</small>
                  </span>
                  <b>{project.title}</b>
                  <span className="project-card-direction">
                    {project.storyBible?.logline || project.direction}
                  </span>
                  <span className="project-card-footer">
                    <span>
                      {project.episodeCount} 集 · 每集约 {formatDuration(project.targetDuration)}
                    </span>
                    <span>
                      {trash ? "内容已保留" : "打开项目"} <ArrowRight size={14} />
                    </span>
                  </span>
                </span>
              </Button>
              <div className="project-card-actions">
                {trash ? (
                  <Button variant="outline" size="sm" onClick={() => onRestore(project.id)}>
                    <ArchiveRestore size={14} /> 恢复项目
                  </Button>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => onTrash(project.id)}>
                    <Trash2 size={14} /> 移入回收站
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="project-no-results">
          <FolderOpen size={24} />
          <b>{trash ? "回收站是空的" : allProjects.length ? "没有符合条件的项目" : "还没有项目"}</b>
          <span>
            {trash
              ? "移入回收站的项目会保留在这里，支持恢复。"
              : allProjects.length
                ? "试试更短的关键词，或更换状态筛选。"
                : "先开启创作会话，确认故事后创建项目，项目会出现在这里。"}
          </span>
          {!trash && allProjects.length === 0 && (
            <Button variant="default" onClick={() => onNew()}>
              <Plus size={15} /> 开始创作会话
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
