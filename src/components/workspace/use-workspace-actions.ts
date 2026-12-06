"use client";
import { api } from "@/components/client-api";
import type { CreativeSessionSummary } from "@/lib/types";
import { resolveWorkspaceRoute, workspacePaths, type SettingsTab } from "@/lib/workspace-routes";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useWorkspace } from "./workspace-provider";
export function useWorkspaceActions() {
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const route = resolveWorkspaceRoute(pathname, query.toString());
  const {
    providers,
    refreshProjects,
    refreshCreativeSessions,
    trashedProjects,
    setError,
    setNotice,
  } = useWorkspace();
  function pushPath(path: string) {
    router.prefetch(path.split("?")[0] ?? path);
    router.push(path);
  }
  function openSettings(tab: SettingsTab = "text") {
    const kind = tab === "text" || tab === "image" || tab === "video";
    pushPath(workspacePaths.models(kind && !providers[tab] ? "vendors" : tab));
  }
  function handleMissingModel(reason: unknown) {
    const error = reason as Error & { code?: string; kind?: string };
    if (error?.code !== "MODEL_NOT_ASSIGNED") return false;
    pushPath(
      workspacePaths.models(
        "assignments",
        error.kind === "image" || error.kind === "video" ? error.kind : "text",
      ),
    );
    return true;
  }
  async function moveProjectToTrash(id: string) {
    if (!window.confirm("将项目移入回收站？项目、剧本和已生成素材都会保留，可从回收站恢复。"))
      return;
    try {
      await api(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "trash" }),
      });
      await Promise.all([refreshProjects(), refreshProjects("trash"), refreshCreativeSessions()]);
      setNotice("项目已移入回收站，可以在 7 天内恢复。");
      pushPath(workspacePaths.trash);
    } catch (e) {
      setError(e instanceof Error ? e.message : "移入回收站失败");
    }
  }
  async function restoreProject(id: string) {
    try {
      await api(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "restore" }),
      });
      await Promise.all([refreshProjects(), refreshProjects("trash"), refreshCreativeSessions()]);
      setNotice("项目已恢复到项目列表。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "恢复项目失败");
    }
  }
  async function permanentlyDeleteProject(id: string) {
    const project = trashedProjects.find((p) => p.id === id);
    if (
      !project ||
      !window.confirm(`永久删除“${project.title}”？项目、剧本和本地生成素材都将无法恢复。`)
    )
      return;
    try {
      await api(`/api/projects/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "delete-permanent" }),
      });
      await refreshProjects("trash");
      setNotice("项目已永久删除。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "永久删除失败");
    }
  }
  async function deleteCreativeSession(session: CreativeSessionSummary) {
    if (
      !window.confirm(
        `删除会话“${session.title}”？这条会话的消息也会删除；关联项目和项目内容会保留。`,
      )
    )
      return;
    try {
      await api(`/api/creative-chat/session?sessionId=${encodeURIComponent(session.id)}`, {
        method: "DELETE",
      });
      await refreshCreativeSessions();
      if (route.sessionId === session.id)
        router.replace(
          route.projectId ? workspacePaths.project(route.projectId) : workspacePaths.sessions,
        );
      setNotice("会话已删除，关联项目仍然保留。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除会话失败");
    }
  }
  return {
    openSettings,
    handleMissingModel,
    moveProjectToTrash,
    restoreProject,
    permanentlyDeleteProject,
    deleteCreativeSession,
  };
}
