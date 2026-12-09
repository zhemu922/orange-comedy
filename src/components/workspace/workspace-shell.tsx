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
import { startTransition, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useWorkspaceActions } from "./use-workspace-actions";
import { useWorkspace } from "./workspace-provider";

function routeFromHref(href: string): WorkspaceRoute {
  const queryIndex = href.indexOf("?");
  const path = queryIndex >= 0 ? href.slice(0, queryIndex) : href;
  const search = queryIndex >= 0 ? href.slice(queryIndex + 1) : "";
  return resolveWorkspaceRoute(path, search);
}

function hrefParts(href: string): { path: string; search: string } {
  const queryIndex = href.indexOf("?");
  if (queryIndex < 0) return { path: href, search: "" };
  return { path: href.slice(0, queryIndex), search: href.slice(queryIndex + 1) };
}

function sameLocation(href: string, pathname: string, search: string): boolean {
  const target = hrefParts(href);
  return target.path === pathname && target.search === search;
}

/** Static workspace destinations worth warming before the first click. */
const PREFETCH_HREFS = [
  workspacePaths.home,
  workspacePaths.projects,
  workspacePaths.skills,
  workspacePaths.trash,
  workspacePaths.logs,
  workspacePaths.team,
  workspacePaths.costs,
  workspacePaths.profile,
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
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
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
    // Compare real URL — settings pages (team/costs/admin/profile) share the same
    // coarse WorkspaceRoute and must still push between each other.
    if (sameLocation(path, pathname, query.toString())) {
      setPendingHref(null);
      return;
    }
    setPendingHref(path);
    prefetchPath(path);
    startTransition(() => {
      router.push(path);
    });
  }

  useEffect(() => {
    for (const href of PREFETCH_HREFS) {
      const bare = href.split("?")[0] ?? href;
      if (!bare || prefetchedRef.current.has(bare)) continue;
      prefetchedRef.current.add(bare);
      router.prefetch(bare);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json().catch(() => ({}))) as {
          user?: { isSuperAdmin?: boolean };
        };
        if (!cancelled) setIsSuperAdmin(Boolean(payload.user?.isSuperAdmin));
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openSettings(tab: SettingsTab = "text") {
    const kind = tab === "text" || tab === "image" || tab === "video";
    navigate(workspacePaths.models(kind && !workspace.providers[tab] ? "vendors" : tab));
  }

  useEffect(() => {
    if (!pendingHref) return;
    if (!sameLocation(pendingHref, pathname, query.toString())) return;
    const timer = window.setTimeout(() => setPendingHref(null), 0);
    return () => window.clearTimeout(timer);
  }, [pendingHref, pathname, query]);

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
        onOpenAdmin={() => navigate(workspacePaths.admin)}
        onOpenSettings={openSettings}
        isSuperAdmin={isSuperAdmin}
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
