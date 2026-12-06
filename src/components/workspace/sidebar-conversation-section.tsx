"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import { SidebarSessionLink } from "@/components/workspace/sidebar-session-link";
import type { CreativeSessionSummary, ProjectRecord } from "@/lib/types";
import type { StudioModule } from "@/lib/workspace-routes";
import { FolderOpen, LoaderCircle, MessagesSquare, Search, X } from "lucide-react";

export function SidebarConversationSection({
  collapsed,
  studioModule,
  sessionsLoading,
  creationSessionId,
  activeProjectId,
  chatBusy,
  sessionQuery,
  onSessionQueryChange,
  visibleProjects,
  draftSessions,
  hasVisibleConversation,
  onNewCreation,
  onOpenSession,
  onDeleteSession,
  onOpenProject,
  onOpenProjectManagement,
}: {
  collapsed: boolean;
  studioModule: StudioModule;
  sessionsLoading: boolean;
  creationSessionId: string;
  activeProjectId: string;
  chatBusy: boolean;
  sessionQuery: string;
  onSessionQueryChange: (value: string) => void;
  visibleProjects: ProjectRecord[];
  draftSessions: CreativeSessionSummary[];
  hasVisibleConversation: boolean;
  onNewCreation: () => void;
  onOpenSession: (session: CreativeSessionSummary) => void;
  onDeleteSession: (session: CreativeSessionSummary) => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenProjectManagement: () => void;
}) {
  return (
    <section
      className="side-project-group sidebar-menu-section sidebar-project-section"
      aria-label="项目对话"
    >
      <div className="side-section-label">项目对话</div>
      <SidebarHint enabled={collapsed} label="新建创作">
        <Button
          unstyled
          variant="default"
          size="default"
          className="side-link side-new-creation"
          aria-label="新建创作"
          onClick={onNewCreation}
        >
          <MessagesSquare size={17} aria-hidden="true" />
          <span>新建创作</span>
        </Button>
      </SidebarHint>
      <SidebarHint enabled={collapsed} label="项目与对话">
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link side-project-management-link ${studioModule === "projects" ? "side-link-active" : ""}`}
          aria-label="项目与对话"
          onClick={onOpenProjectManagement}
        >
          <FolderOpen size={17} /> <span>全部项目</span>
        </Button>
      </SidebarHint>
      <div className="side-project-search" role="search">
        <Search size={14} aria-hidden="true" />
        <Input
          id="project-conversation-search"
          value={sessionQuery}
          onChange={(event) => onSessionQueryChange(event.target.value)}
          placeholder="搜索项目或对话"
          aria-label="搜索项目或对话"
        />
        {sessionQuery && (
          <Button
            variant="ghost"
            size="icon"
            type="button"
            onClick={() => onSessionQueryChange("")}
            aria-label="清除搜索"
          >
            <X size={12} />
          </Button>
        )}
      </div>
      <div className="project-conversation-tree" role="list" aria-label="项目与历史对话">
        {!sessionsLoading && !hasVisibleConversation && (
          <div
            className={`side-project-empty ${sessionQuery.trim() ? "is-filtered" : ""}`}
            role="status"
            aria-label={sessionQuery.trim() ? "没有匹配的项目或对话" : "暂无项目或对话"}
          >
            <SidebarHint
              enabled={collapsed}
              label={
                sessionQuery.trim()
                  ? "没有匹配的项目或对话，试试其他关键词"
                  : "创建项目或开始创作后，历史对话会显示在这里"
              }
            >
              <span className="side-project-empty-icon" aria-hidden="true">
                {sessionQuery.trim() ? <Search size={14} /> : <FolderOpen size={14} />}
              </span>
            </SidebarHint>
            <span className="side-project-empty-copy">
              <b>{sessionQuery.trim() ? "没有匹配的内容" : "暂无项目或对话"}</b>
              <small>{sessionQuery.trim() ? "试试其他关键词" : "新建创作后会显示在这里"}</small>
            </span>
          </div>
        )}
        {visibleProjects.map((project) => {
          const meta =
            project.status === "generating"
              ? "正在创作"
              : `${project.episodeCount} 集 · ${project.generationMode === "ai" ? "AI" : "Demo"}`;
          const titleInitial = Array.from(project.title.trim())[0] || "项";
          return (
            <div className="project-conversation-group" role="listitem" key={project.id}>
              <SidebarHint enabled={collapsed} label={`${project.title} · ${meta}`}>
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  className={`project-link ${project.id === activeProjectId ? "project-link-active" : ""}`}
                  title={collapsed ? undefined : project.title}
                  aria-label={project.title}
                  onClick={() => onOpenProject(project)}
                >
                  <span className="project-mark" aria-hidden="true">
                    {titleInitial}
                  </span>
                  <span className="project-link-copy">
                    <span>{project.title}</span>
                    <small>{meta}</small>
                  </span>
                  {project.status === "generating" && <LoaderCircle className="spin" size={13} />}
                </Button>
              </SidebarHint>
            </div>
          );
        })}
        {draftSessions.length > 0 && (
          <div className="unassigned-conversations" role="listitem">
            <div className="side-project-recent-label">创作草稿</div>
            <div className="unassigned-conversation-list" role="list">
              {draftSessions.map((session) => (
                <SidebarSessionLink
                  key={session.id}
                  session={session}
                  active={session.id === creationSessionId}
                  collapsed={collapsed}
                  chatBusy={chatBusy}
                  onOpen={onOpenSession}
                  onDelete={onDeleteSession}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
