import type { CreationSessionRecord, ProjectBundle } from "../../lib/types";
import type { WorkspaceRoute } from "../../lib/workspace-routes";
import { workspacePaths } from "../../lib/workspace-routes";

type RouteRequest = <T>(url: string, init?: RequestInit) => Promise<T>;

export interface WorkspaceRouteData {
  project?: ProjectBundle;
  session?: CreationSessionRecord;
  redirectTo?: string;
}

// Fetch first and validate the entire destination before the view commits any data.
export async function loadWorkspaceRoute(
  route: WorkspaceRoute,
  request: RouteRequest,
  signal: AbortSignal,
): Promise<WorkspaceRouteData> {
  signal.throwIfAborted();
  if (route.redirectTo) return { redirectTo: route.redirectTo };
  const sessionRequest = route.sessionId
    ? request<{ session: CreationSessionRecord }>(
        `/api/creative-chat/session?sessionId=${encodeURIComponent(route.sessionId)}`,
        { signal },
      )
    : Promise.resolve(null);
  const [project, result] = await Promise.all([
    route.projectId
      ? request<ProjectBundle>(`/api/projects/${encodeURIComponent(route.projectId)}`, { signal })
      : Promise.resolve(undefined),
    sessionRequest,
  ]);
  signal.throwIfAborted();
  const session = result?.session;
  if (route.sessionId && !session) throw new Error("会话不存在或返回内容不完整。");
  if (session && session.id !== route.sessionId) throw new Error("会话编号与请求不匹配。");
  if (project && project.id !== route.projectId) throw new Error("项目编号与请求不匹配。");
  if (route.page === "project" && session) {
    if (session.status !== "created" || session.projectId !== route.projectId) {
      throw new Error("这条讨论与当前项目不匹配。");
    }
    return { redirectTo: workspacePaths.projectChat(route.projectId!) };
  }
  if (route.page === "session" && session?.status === "created") {
    if (!session.projectId) throw new Error("这个会话尚未关联项目。");
    return {
      redirectTo:
        session.conversationType === "creation"
          ? workspacePaths.project(session.projectId)
          : workspacePaths.projectChat(session.projectId),
    };
  }
  return { project, session };
}
