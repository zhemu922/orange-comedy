"use client";

import { Button } from "@/components/ui/button";
import { WorkspaceSidebar } from "@/components/workspace/workspace-sidebar";
import { builtinSkillLibrary } from "@/lib/skill-catalog";
import {
  resolveWorkspaceRoute,
  workspacePaths,
  type SettingsTab,
  type WorkspaceRoute,
} from "@/lib/workspace-routes";
import { Menu, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWorkspaceActions } from "./use-workspace-actions";
import { useWorkspace } from "./workspace-provider";

function routeFromHref(href: string): WorkspaceRoute {
  const queryIndex = href.indexOf("?");
  const path = queryIndex >= 0 ? href.slice(0, queryIndex) : href;
  const search = queryIndex >= 0 ? href.slice(queryIndex + 1) : "";
  return resolveWorkspaceRoute(path, search);
}

function routesMatch(left: WorkspaceRoute, right: WorkspaceRoute): boolean {
  return (
    left.module === right.module &&
    left.page === right.page &&
    (left.projectId ?? "") === (right.projectId ?? "") &&
    (left.sessionId ?? "") === (right.sessionId ?? "") &&
    left.modelTab === right.modelTab &&
    (left.modelVendorId ?? "") === (right.modelVendorId ?? "")
  );
}

/** Static workspace destinations worth warming before the first click. */
const PREFETCH_HREFS = [
  workspacePaths.home,
  workspacePaths.projects,
  workspacePaths.skills,
  workspacePaths.trash,
  workspacePaths.logs,
  workspacePaths.models("overview"),
] as const;

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const route = resolveWorkspaceRoute(pathname, query.toString());
  const workspace = useWorkspace();
  const actions = useWorkspaceActions();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [mobileNav, setMobileNav] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const prefetchedRef = useRef(new Set<string>());

  const pendingRoute = useMemo(
    () => (pendingHref ? routeFromHref(pendingHref) : null),
    [pendingHref],
  );
  const viewRoute = pendingRoute ?? route;

  function prefetchPath(path: string) {
    const bare = path.split("?")[0] ?? path;
    if (!bare || prefetchedRef.current.has(bare)) return;
    prefetchedRef.current.add(bare);
    router.prefetch(bare);
  }

  function navigate(path: string) {
    setMobileNav(false);
    const next = routeFromHref(path);
    if (routesMatch(next, route)) {
      setPendingHref(null);
      return;
    }
    setPendingHref(path);
    prefetchPath(path);
    router.push(path);
  }

  useEffect(() => {
    for (const href of PREFETCH_HREFS) {
      const bare = href.split("?")[0] ?? href;
      if (!bare || prefetchedRef.current.has(bare)) continue;
      prefetchedRef.current.add(bare);
      router.prefetch(bare);
    }
  }, [router]);

  function openSettings(tab: SettingsTab = "text") {
    const kind = tab === "text" || tab === "image" || tab === "video";
    navigate(workspacePaths.models(kind && !workspace.providers[tab] ? "vendors" : tab));
  }

  useEffect(() => {
    if (!pendingRoute) return;
    if (routesMatch(pendingRoute, route)) setPendingHref(null);
  }, [pendingRoute, route]);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  const scrollClassName = [
    "content-scroll",
    viewRoute.page === "session" ? "content-scroll-creation" : "",
    viewRoute.page === "project" ? "content-scroll-project" : "",
    viewRoute.page === "skills" ? "content-scroll-skills" : "",
    viewRoute.module === "models" ? "content-scroll-models" : "",
    pendingHref ? "content-scroll-navigating" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <main className={`studio-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      <WorkspaceSidebar
        collapsed={sidebarCollapsed}
        mobileNav={mobileNav}
        studioModule={viewRoute.module}
        modelTab={viewRoute.modelTab}
        providers={workspace.providers}
        sessions={workspace.creativeSessions}
        sessionsLoading={workspace.loading}
        creationSessionId={viewRoute.page === "session" ? (viewRoute.sessionId ?? "") : ""}
        activeProjectId={viewRoute.projectId ?? ""}
        chatBusy={Boolean(workspace.busySessionId)}
        projects={workspace.projects}
        trashCount={workspace.trashedProjects.length}
        skillCount={builtinSkillLibrary.length}
        onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
        onCloseMobileNav={() => setMobileNav(false)}
        onNewCreation={() => navigate(workspacePaths.home)}
        onOpenSession={(session) =>
          navigate(
            session.projectId
              ? workspacePaths.projectChat(session.projectId)
              : workspacePaths.session(session.id),
          )
        }
        onDeleteSession={(session) => void actions.deleteCreativeSession(session)}
        onOpenProject={(project) => navigate(workspacePaths.projectChat(project.id))}
        onOpenProjectManagement={() => navigate(workspacePaths.projects)}
        onOpenSkills={() => navigate(workspacePaths.skills)}
        onOpenModels={() => openSettings("overview")}
        onOpenLogs={() => navigate(workspacePaths.logs)}
        onOpenTrash={() => navigate(workspacePaths.trash)}
        onOpenTeam={() => navigate(workspacePaths.team)}
        onOpenCosts={() => navigate(workspacePaths.costs)}
        onOpenSettings={openSettings}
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
          className={scrollClassName}
          aria-busy={pendingHref ? true : undefined}
        >
          {/* Single page inset for every workspace module. Feature pages must not re-pad. */}
          <div className="workspace-main">{children}</div>
        </div>
      </section>
    </main>
  );
}
