"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import type {
  CreativeSessionSummary,
  ProjectRecord,
  ProviderCapabilities as Providers,
} from "@/lib/types";
import {
  Film,
  FolderOpen,
  ImagePlus,
  Layers3,
  LoaderCircle,
  MessageCircle,
  MessagesSquare,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  ScrollText,
  Search,
  Server,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import type { SettingsTab, StudioModule } from "@/lib/workspace-routes";
export type { SettingsTab, StudioModule } from "@/lib/workspace-routes";

type SettingsDestination = "text" | "image" | "video" | "vendors";

type StudioSidebarProps = {
  collapsed: boolean;
  mobileNav: boolean;
  studioModule: StudioModule;
  modelTab: SettingsTab;
  providers: Providers;
  sessions: CreativeSessionSummary[];
  sessionsLoading: boolean;
  creationSessionId: string;
  projectChatSessionId: string;
  activeProjectId: string;
  chatBusy: boolean;
  projects: ProjectRecord[];
  trashCount: number;
  skillCount: number;
  onToggleCollapsed: () => void;
  onCloseMobileNav: () => void;
  onOpenSessions: () => void;
  onOpenSession: (session: CreativeSessionSummary) => void;
  onDeleteSession: (session: CreativeSessionSummary) => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenProjectManagement: () => void;
  onOpenSkills: () => void;
  onOpenModels: () => void;
  onOpenLogs: () => void;
  onOpenTrash: () => void;
  onOpenSettings: (tab: SettingsDestination) => void;
};

export function StudioSidebar({
  collapsed,
  mobileNav,
  studioModule,
  modelTab,
  providers,
  sessions,
  sessionsLoading,
  creationSessionId,
  projectChatSessionId,
  activeProjectId,
  chatBusy,
  projects,
  trashCount,
  skillCount,
  onToggleCollapsed,
  onCloseMobileNav,
  onOpenSessions,
  onOpenSession,
  onDeleteSession,
  onOpenProject,
  onOpenProjectManagement,
  onOpenSkills,
  onOpenModels,
  onOpenLogs,
  onOpenTrash,
  onOpenSettings,
}: StudioSidebarProps) {
  const [sessionQuery, setSessionQuery] = useState("");
  const [projectQuery, setProjectQuery] = useState("");
  const visibleSessions = useMemo(() => {
    const query = sessionQuery.trim().toLocaleLowerCase();
    if (!query) return sessions;
    return sessions.filter((session) =>
      [session.title, session.projectTitle, session.preview]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query)),
    );
  }, [sessionQuery, sessions]);
  const visibleProjects = useMemo(() => {
    const query = projectQuery.trim().toLocaleLowerCase();
    if (!query) return projects;
    return projects.filter((project) =>
      [project.title, project.direction, project.genre]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(query)),
    );
  }, [projectQuery, projects]);

  return (
    <TooltipProvider delayDuration={250}>
      {mobileNav && (
        <Button className="sidebar-scrim" onClick={onCloseMobileNav} aria-label="关闭导航菜单" />
      )}
      <aside
        id="studio-navigation"
        className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}
        aria-label="主导航"
      >
        <div className="brand-row">
          <SidebarHint enabled={collapsed} label="OrangeComedy · 品牌标识">
            <div className="brand-mark" role="img" aria-label="OrangeComedy 品牌标识">
              <span className="brand-sun" />
              <span className="brand-line" />
            </div>
          </SidebarHint>
          <div>
            <div className="brand-name">
              orange<span>comedy</span>
            </div>
            <div className="brand-caption">AI DRAMA STUDIO</div>
          </div>
          <SidebarHint enabled label={collapsed ? "展开侧边栏" : "收起侧边栏"}>
            <Button
              variant="ghost"
              size="icon"
              className="sidebar-collapse-toggle"
              onClick={onToggleCollapsed}
              aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
              aria-controls="studio-navigation"
              aria-expanded={!collapsed}
            >
              {collapsed ? <PanelLeft size={18} /> : <PanelRight size={18} />}
            </Button>
          </SidebarHint>
        </div>
        <section className="sidebar-creative-space" aria-label="创作空间">
          <div className="side-section-label">创作空间</div>
          <SidebarHint enabled={collapsed} label="创作会话">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link ${studioModule === "sessions" ? "side-link-active" : ""}`}
              aria-label="创作会话"
              onClick={onOpenSessions}
            >
              <MessagesSquare size={17} /> <span>创作会话</span>
              <span className="side-count">{sessions.length}</span>
            </Button>
          </SidebarHint>
          <div className="side-session-list-label">最近会话</div>
          <div className="side-session-search" role="search">
            <Search size={14} aria-hidden="true" />
            <Input
              id="recent-session-search"
              value={sessionQuery}
              onChange={(event) => setSessionQuery(event.target.value)}
              placeholder="搜索会话"
              aria-label="搜索最近会话"
            />
            {sessionQuery && (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={() => setSessionQuery("")}
                aria-label="清除会话搜索"
              >
                <X size={12} />
              </Button>
            )}
          </div>
          <div className="side-session-list" role="list" aria-label="已保存的创作会话">
            {visibleSessions.map((session) => {
              const active =
                session.id === creationSessionId || session.id === projectChatSessionId;
              return (
                <div className="side-session-row" role="listitem" key={session.id}>
                  <SidebarHint enabled={collapsed} label={`打开会话：${session.title}`}>
                    <Button
                      unstyled
                      variant="default"
                      size="default"
                      className={`side-session-open ${active ? "side-session-open-active" : ""}`}
                      onClick={() => onOpenSession(session)}
                      title={collapsed ? undefined : session.title}
                      aria-label={`打开会话：${session.title}`}
                    >
                      <MessageCircle size={14} />
                      <span className="side-session-copy">
                        <span>{session.title}</span>
                        <small>{session.projectTitle ?? "未创建项目"}</small>
                      </span>
                    </Button>
                  </SidebarHint>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="side-session-delete"
                    onClick={() => onDeleteSession(session)}
                    disabled={active && chatBusy}
                    title={
                      active && chatBusy ? "对话进行中，暂不能删除" : `删除会话：${session.title}`
                    }
                    aria-label={`删除会话：${session.title}`}
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              );
            })}
            {!sessionsLoading && visibleSessions.length === 0 && (
              <div
                className={`side-session-empty ${sessionQuery.trim() ? "is-filtered" : ""}`}
                role="status"
                aria-label={sessionQuery.trim() ? "没有匹配的会话" : "暂无会话"}
              >
                <SidebarHint
                  enabled={collapsed}
                  label={
                    sessionQuery.trim()
                      ? "没有匹配的会话，试试其他关键词"
                      : "暂无会话，新建会话后会显示在这里"
                  }
                >
                  <span className="side-session-empty-icon" aria-hidden="true">
                    {sessionQuery.trim() ? <Search size={14} /> : <MessagesSquare size={14} />}
                  </span>
                </SidebarHint>
                <span className="side-session-empty-copy">
                  <b>{sessionQuery.trim() ? "没有匹配的会话" : "暂无会话"}</b>
                  <small>{sessionQuery.trim() ? "试试其他关键词" : "新建会话后会显示在这里"}</small>
                </span>
              </div>
            )}
          </div>
        </section>
        <section
          className="side-project-group sidebar-menu-section sidebar-project-section"
          aria-label="项目管理与最近项目"
        >
          <div className="side-section-label side-section-spaced">项目</div>
          <SidebarHint enabled={collapsed} label="项目管理">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link side-project-management-link ${studioModule === "projects" ? "side-link-active" : ""}`}
              aria-label="项目管理"
              onClick={onOpenProjectManagement}
            >
              <FolderOpen size={17} /> <span>项目管理</span>
              <span className="side-count">{projects.length}</span>
            </Button>
          </SidebarHint>
          <div className="side-project-recent-label">最近项目</div>
          <div className="side-project-search" role="search">
            <Search size={14} aria-hidden="true" />
            <Input
              id="recent-project-search"
              value={projectQuery}
              onChange={(event) => setProjectQuery(event.target.value)}
              placeholder="搜索项目"
              aria-label="搜索最近项目"
            />
            {projectQuery && (
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={() => setProjectQuery("")}
                aria-label="清除项目搜索"
              >
                <X size={12} />
              </Button>
            )}
          </div>
          <div className="project-list">
            {visibleProjects.length === 0 && (
              <div
                className={`side-project-empty ${projectQuery.trim() ? "is-filtered" : ""}`}
                role="status"
                aria-label={projectQuery.trim() ? "没有匹配的项目" : "暂无项目"}
              >
                <SidebarHint
                  enabled={collapsed}
                  label={
                    projectQuery.trim()
                      ? "没有匹配的项目，试试其他关键词"
                      : "暂无项目，创建项目后会显示在这里"
                  }
                >
                  <span className="side-project-empty-icon" aria-hidden="true">
                    {projectQuery.trim() ? <Search size={14} /> : <FolderOpen size={14} />}
                  </span>
                </SidebarHint>
                <span className="side-project-empty-copy">
                  <b>{projectQuery.trim() ? "没有匹配的项目" : "暂无项目"}</b>
                  <small>{projectQuery.trim() ? "试试其他关键词" : "创建项目后会显示在这里"}</small>
                </span>
              </div>
            )}
            {visibleProjects.map((project, index) => (
              <SidebarHint key={project.id} enabled={collapsed} label={project.title}>
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  className={`project-link ${project.id === activeProjectId ? "project-link-active" : ""}`}
                  title={collapsed ? undefined : project.title}
                  aria-label={project.title}
                  onClick={() => onOpenProject(project)}
                >
                  <span className={`project-dot dot-${index % 4}`} />
                  <span className="project-link-copy">
                    <span>{project.title}</span>
                    <small>
                      {project.status === "generating"
                        ? "正在创作"
                        : `${project.episodeCount} 集 · ${project.generationMode === "ai" ? "AI" : "Demo"}`}
                    </small>
                  </span>
                  {project.status === "generating" && <LoaderCircle className="spin" size={13} />}
                </Button>
              </SidebarHint>
            ))}
          </div>
        </section>
        <section className="sidebar-menu-section sidebar-tools-section" aria-label="创作工具">
          <div className="side-section-label side-section-spaced">创作工具</div>
          <SidebarHint enabled={collapsed} label="Skill 模块">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link ${studioModule === "skills" ? "side-link-active" : ""}`}
              aria-label="Skill 模块"
              onClick={onOpenSkills}
            >
              <Layers3 size={17} /> <span>Skill 模块</span>
              <span className="side-count">{skillCount}</span>
            </Button>
          </SidebarHint>
          <SidebarHint enabled={collapsed} label="模型与工具">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link model-settings-nav-link ${studioModule === "models" && modelTab !== "logs" ? "side-link-active" : ""}`}
              aria-label="模型与工具"
              onClick={onOpenModels}
            >
              <Server size={17} /> <span>模型与工具</span>
              <span className="side-count">
                {providers.videoEngines.model || providers.text || providers.image
                  ? "已连接"
                  : "配置"}
              </span>
            </Button>
          </SidebarHint>
        </section>
        <section className="sidebar-menu-section sidebar-management-section" aria-label="管理">
          <div className="side-section-label side-section-spaced">管理</div>
          <SidebarHint enabled={collapsed} label="错误日志">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link ${studioModule === "models" && modelTab === "logs" ? "side-link-active" : ""}`}
              aria-label="错误日志"
              onClick={onOpenLogs}
            >
              <ScrollText size={17} /> <span>错误日志</span>
            </Button>
          </SidebarHint>
          <SidebarHint enabled={collapsed} label="回收站">
            <Button
              unstyled
              variant="default"
              size="default"
              className={`side-link ${studioModule === "trash" ? "side-link-active" : ""}`}
              aria-label="回收站"
              onClick={onOpenTrash}
            >
              <Trash2 size={17} /> <span>回收站</span>
              {trashCount > 0 && <span className="side-count">{trashCount}</span>}
            </Button>
          </SidebarHint>
        </section>
        <div className="sidebar-bottom">
          <div className="profile-row">
            <SidebarHint enabled={collapsed} label="Orange Studio · 本地创作空间">
              <div className="avatar-small" role="img" aria-label="本地创作空间标识">
                O
              </div>
            </SidebarHint>
            <div>
              <b>Orange Studio</b>
              <small>本地创作空间</small>
            </div>
            <DropdownMenu>
              <SidebarHint enabled={collapsed} label="工作空间设置">
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="workspace-menu-trigger muted-icon"
                    aria-label="打开工作空间菜单"
                    title={collapsed ? undefined : "更多选项"}
                  >
                    <MoreHorizontal size={18} />
                  </Button>
                </DropdownMenuTrigger>
              </SidebarHint>
              <DropdownMenuContent
                align="end"
                side="right"
                sideOffset={12}
                collisionPadding={14}
                className="workspace-menu"
                aria-label="工作空间设置"
              >
                <div className="workspace-menu-heading">
                  <b>模型配置</b>
                  <span>选择配置项查看连接状态</span>
                </div>
                <DropdownMenuItem onSelect={() => onOpenSettings("text")}>
                  <MessageCircle size={15} />
                  <span>文本创作</span>
                  <small className={providers.text ? "is-configured" : "is-unconfigured"}>
                    {providers.text ? "已配置" : "未配置"}
                  </small>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onOpenSettings("image")}>
                  <ImagePlus size={15} />
                  <span>图像生成</span>
                  <small className={providers.image ? "is-configured" : "is-unconfigured"}>
                    {providers.image ? "已配置" : "未配置"}
                  </small>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onOpenSettings("video")}>
                  <Film size={15} />
                  <span>视频渲染</span>
                  <small className={providers.video ? "is-configured" : "is-unconfigured"}>
                    {providers.video ? "已配置" : "未配置"}
                  </small>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onOpenSettings("vendors")}>
                  <Server size={15} />
                  <span>管理模型与工具</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="workspace-menu-separator" />
                <div
                  className={`workspace-menu-footnote ${providers.ffmpeg ? "is-configured" : "is-unconfigured"}`}
                >
                  <Settings2 size={13} />
                  <span>MP4 合成 {providers.ffmpeg ? "已配置" : "未配置"}</span>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </aside>
    </TooltipProvider>
  );
}
