export type StudioModule = "projects" | "sessions" | "skills" | "models" | "trash";
export type ModelRole = "text" | "image" | "video";
export type SettingsTab =
  | ModelRole
  | "overview"
  | "vendors"
  | "catalog"
  | "assignments"
  | "comfyui"
  | "logs";

export interface WorkspaceRoute {
  module: StudioModule;
  page: "home" | "session" | "projects" | "project" | "skills" | "models" | "trash";
  projectId?: string;
  sessionId?: string;
  modelTab: SettingsTab;
  modelRole: ModelRole;
  modelVendorId?: string;
  redirectTo?: string;
}

export const workspacePaths = {
  home: "/",
  sessions: "/sessions",
  projects: "/projects",
  skills: "/skills",
  trash: "/trash",
  logs: "/settings/logs",
  team: "/settings/team",
  costs: "/settings/costs",
  profile: "/settings/profile",
  admin: "/settings/admin",
  vendor: (id: string) => `/settings/models/vendors?vendor=${encodeURIComponent(id)}`,
  session: (id: string) => `/sessions/${encodeURIComponent(id)}`,
  project: (id: string) => `/projects/${encodeURIComponent(id)}`,
  projectChat: (projectId: string) => `/projects/${encodeURIComponent(projectId)}?assistant=open`,
  discussion: (projectId: string, sessionId: string) =>
    `/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(sessionId)}`,
  models: (tab: SettingsTab, role: ModelRole = "text") => {
    if (tab === "logs") return "/settings/logs";
    if (tab === "overview") return "/settings/models";
    const assignmentRole = tab === "text" || tab === "image" || tab === "video" ? tab : role;
    const destination = tab === "text" || tab === "image" || tab === "video" ? "assignments" : tab;
    return `/settings/models/${destination}${destination === "assignments" ? `?kind=${assignmentRole}` : ""}`;
  },
};

const settingsTabs = new Set<string>([
  "overview",
  "vendors",
  "catalog",
  "assignments",
  "comfyui",
  "logs",
  "text",
  "image",
  "video",
]);

export function resolveWorkspaceRoute(pathname: string, search = ""): WorkspaceRoute {
  const defaults = { modelTab: "overview", modelRole: "text" } as const;
  let segments: string[];
  try {
    segments = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return { ...defaults, module: "sessions", page: "home", redirectTo: workspacePaths.sessions };
  }
  if (!segments.length || (segments[0] === "sessions" && segments.length === 1)) {
    return { ...defaults, module: "sessions", page: "home" };
  }
  if (segments[0] === "sessions" && segments.length === 2) {
    return { ...defaults, module: "sessions", page: "session", sessionId: segments[1] };
  }
  if (segments[0] === "projects") {
    if (segments.length === 1) return { ...defaults, module: "projects", page: "projects" };
    if (segments.length === 2 || (segments.length === 4 && segments[2] === "discussions")) {
      return {
        ...defaults,
        module: "projects",
        page: "project",
        projectId: segments[1],
        sessionId: segments[3],
      };
    }
  }
  if (segments.length === 1 && (segments[0] === "skills" || segments[0] === "trash")) {
    return { ...defaults, module: segments[0], page: segments[0] };
  }
  if (pathname === workspacePaths.logs) {
    return { ...defaults, module: "models", page: "models", modelTab: "logs" };
  }
  if (
    pathname === workspacePaths.team ||
    pathname === workspacePaths.costs ||
    pathname === workspacePaths.profile ||
    pathname === workspacePaths.admin
  ) {
    return { ...defaults, module: "models", page: "models", modelTab: "overview" };
  }
  if (segments[0] === "settings" && segments[1] === "models" && segments.length <= 3) {
    const query = new URLSearchParams(search);
    const requested = segments[2] ?? query.get("tab") ?? "overview";
    const tab = settingsTabs.has(requested) ? (requested as SettingsTab) : "overview";
    const kind = query.get("kind");
    const role = kind === "image" || kind === "video" ? kind : "text";
    const alias = tab === "text" || tab === "image" || tab === "video";
    const vendorId = tab === "vendors" ? query.get("vendor") || undefined : undefined;
    const canonical = vendorId ? workspacePaths.vendor(vendorId) : workspacePaths.models(tab, role);
    const current = `${pathname}${search ? `?${search.replace(/^\?/, "")}` : ""}`;
    return {
      module: "models",
      page: "models",
      modelTab: alias ? "assignments" : tab,
      modelRole: alias ? tab : role,
      modelVendorId: vendorId,
      redirectTo: canonical === current ? undefined : canonical,
    };
  }
  return { ...defaults, module: "sessions", page: "home", redirectTo: workspacePaths.sessions };
}
