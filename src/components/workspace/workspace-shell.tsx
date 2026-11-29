"use client";
import { Button } from "@/components/ui/button";
import { StudioSidebar } from "@/components/workspace/studio-sidebar";
import { creativeSkills } from "@/lib/skill-catalog";
import { resolveWorkspaceRoute, workspacePaths } from "@/lib/workspace-routes";
import { Menu, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useWorkspaceActions } from "./use-workspace-actions";
import { useWorkspace } from "./workspace-provider";
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const route = resolveWorkspaceRoute(pathname, query.toString());
  const workspace = useWorkspace();
  const actions = useWorkspaceActions();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  function navigate(path: string) {
    setMobileNav(false);
    router.push(path);
  }
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [pathname]);
  return (
    <main className={`studio-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      <StudioSidebar
        collapsed={sidebarCollapsed}
        mobileNav={mobileNav}
        studioModule={route.module}
        modelTab={route.modelTab}
        providers={workspace.providers}
        sessions={workspace.creativeSessions}
        sessionsLoading={workspace.loading}
        creationSessionId={route.page === "session" ? (route.sessionId ?? "") : ""}
        projectChatSessionId={route.page === "project" ? (route.sessionId ?? "") : ""}
        activeProjectId={route.projectId ?? ""}
        chatBusy={Boolean(workspace.busySessionId)}
        projects={workspace.projects}
        trashCount={workspace.trashedProjects.length}
        skillCount={creativeSkills.length}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
        onCloseMobileNav={() => setMobileNav(false)}
        onOpenSessions={() => navigate(workspacePaths.sessions)}
        onOpenSession={(session) =>
          navigate(
            session.projectId
              ? workspacePaths.discussion(session.projectId, session.id)
              : workspacePaths.session(session.id),
          )
        }
        onDeleteSession={(session) => void actions.deleteCreativeSession(session)}
        onOpenProject={(project) => navigate(workspacePaths.project(project.id))}
        onOpenProjectManagement={() => navigate(workspacePaths.projects)}
        onOpenSkills={() => navigate(workspacePaths.skills)}
        onOpenModels={() => actions.openSettings("overview")}
        onOpenLogs={() => navigate(workspacePaths.logs)}
        onOpenTrash={() => navigate(workspacePaths.trash)}
        onOpenSettings={actions.openSettings}
      />
      <section className="main-column">
        <header className="topbar">
          <Button
            variant="ghost"
            size="icon"
            className="icon-button mobile-menu"
            aria-label={mobileNav ? "关闭菜单" : "打开菜单"}
            aria-controls="studio-navigation"
            aria-expanded={mobileNav}
            onClick={() => setMobileNav((v) => !v)}
          >
            {mobileNav ? <X size={20} /> : <Menu size={20} />}
          </Button>
        </header>
        <div
          ref={contentRef}
          className={`content-scroll ${route.page === "session" ? "content-scroll-creation" : ""} ${route.page === "project" ? "content-scroll-project" : ""} ${route.module === "models" ? "content-scroll-models" : ""}`}
        >
          {children}
          <footer className="studio-footer">
            <span>ORANGECOMEDY</span>
            <span>把灵感，拍成故事。</span>
            <span>创作内容保存在当前本地数据目录</span>
          </footer>
        </div>
      </section>
    </main>
  );
}
