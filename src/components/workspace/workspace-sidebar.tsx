"use client";

import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarConversationSection } from "@/components/workspace/sidebar-conversation-section";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import {
  SidebarManagementSection,
  SidebarToolsSection,
} from "@/components/workspace/sidebar-nav-sections";
import { SidebarProfile } from "@/components/workspace/sidebar-profile";
import type {
  CreativeSessionSummary,
  ProjectRecord,
  ProviderCapabilities as Providers,
} from "@/lib/types";
import { PanelLeft, PanelRight } from "lucide-react";
import { useMemo, useState } from "react";

import type { SettingsTab, StudioModule } from "@/lib/workspace-routes";
export type { SettingsTab, StudioModule } from "@/lib/workspace-routes";

type SettingsDestination = "text" | "image" | "video" | "vendors";

export type WorkspaceSidebarProps = {
  collapsed: boolean;
  mobileNav: boolean;
  studioModule: StudioModule;
  modelTab: SettingsTab;
  providers: Providers;
  sessions: CreativeSessionSummary[];
  sessionsLoading: boolean;
  creationSessionId: string;
  activeProjectId: string;
  chatBusy: boolean;
  projects: ProjectRecord[];
  trashCount: number;
  skillCount: number;
  onToggleCollapsed: () => void;
  onCloseMobileNav: () => void;
  onNewCreation: () => void;
  onOpenSession: (session: CreativeSessionSummary) => void;
  onDeleteSession: (session: CreativeSessionSummary) => void;
  onOpenProject: (project: ProjectRecord) => void;
  onOpenProjectManagement: () => void;
  onOpenSkills: () => void;
  onOpenModels: () => void;
  onOpenLogs: () => void;
  onOpenTrash: () => void;
  onOpenTeam: () => void;
  onOpenCosts: () => void;
  onOpenAdmin: () => void;
  onOpenSettings: (tab: SettingsDestination) => void;
  isSuperAdmin?: boolean;
};

export function WorkspaceSidebar({
  collapsed,
  mobileNav,
  studioModule,
  modelTab,
  providers,
  sessions,
  sessionsLoading,
  creationSessionId,
  activeProjectId,
  chatBusy,
  projects,
  trashCount,
  skillCount,
  onToggleCollapsed,
  onCloseMobileNav,
  onNewCreation,
  onOpenSession,
  onDeleteSession,
  onOpenProject,
  onOpenProjectManagement,
  onOpenSkills,
  onOpenModels,
  onOpenLogs,
  onOpenTrash,
  onOpenTeam,
  onOpenCosts,
  onOpenAdmin,
  onOpenSettings,
  isSuperAdmin = false,
}: WorkspaceSidebarProps) {
  const [sessionQuery, setSessionQuery] = useState("");
  const searchQuery = sessionQuery.trim().toLocaleLowerCase();
  const visibleSessions = useMemo(() => {
    if (!searchQuery) return sessions;
    return sessions.filter((session) =>
      [session.title, session.projectTitle, session.preview]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(searchQuery)),
    );
  }, [searchQuery, sessions]);
  const visibleProjects = useMemo(() => {
    if (!searchQuery) return projects;
    return projects.filter((project) =>
      [project.title, project.direction, project.genre]
        .filter(Boolean)
        .some((value) => value!.toLocaleLowerCase().includes(searchQuery)),
    );
  }, [projects, searchQuery]);
  // listCreativeSessions only returns draft creation chats; projects carry their own dialogue.
  const draftSessions = visibleSessions;
  const hasVisibleConversation = visibleProjects.length > 0 || draftSessions.length > 0;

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
            <div className="brand-mark" role="img" aria-label="OrangeComedy">
              <span className="brand-sun" />
              <span className="brand-line" />
            </div>
          </SidebarHint>
          <div className="brand-copy">
            <div className="brand-name">
              orange<span>comedy</span>
            </div>
            <div className="brand-caption">AI Drama Studio</div>
          </div>
          {collapsed ? <span className="brand-compact-title">Orange</span> : null}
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
        <SidebarConversationSection
          collapsed={collapsed}
          studioModule={studioModule}
          sessionsLoading={sessionsLoading}
          creationSessionId={creationSessionId}
          activeProjectId={activeProjectId}
          chatBusy={chatBusy}
          sessionQuery={sessionQuery}
          onSessionQueryChange={setSessionQuery}
          visibleProjects={visibleProjects}
          draftSessions={draftSessions}
          hasVisibleConversation={hasVisibleConversation}
          onNewCreation={onNewCreation}
          onOpenSession={onOpenSession}
          onDeleteSession={onDeleteSession}
          onOpenProject={onOpenProject}
          onOpenProjectManagement={onOpenProjectManagement}
        />
        <SidebarToolsSection
          collapsed={collapsed}
          studioModule={studioModule}
          modelTab={modelTab}
          providers={providers}
          skillCount={skillCount}
          onOpenSkills={onOpenSkills}
          onOpenModels={onOpenModels}
        />
        <SidebarManagementSection
          collapsed={collapsed}
          studioModule={studioModule}
          modelTab={modelTab}
          trashCount={trashCount}
          isSuperAdmin={isSuperAdmin}
          onOpenLogs={onOpenLogs}
          onOpenTrash={onOpenTrash}
          onOpenTeam={onOpenTeam}
          onOpenCosts={onOpenCosts}
          onOpenAdmin={onOpenAdmin}
        />
        <SidebarProfile
          collapsed={collapsed}
          providers={providers}
          onOpenSettings={onOpenSettings}
        />
      </aside>
    </TooltipProvider>
  );
}

/** @deprecated Prefer WorkspaceSidebar; kept for existing imports. */
export const StudioSidebar = WorkspaceSidebar;
