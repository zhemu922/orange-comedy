"use client";

import type { ChatMessage } from "@/components/chat/chat-types";
import { restoreChatMessages } from "@/components/chat/restore-messages";
import { api } from "@/components/client-api";
import { loadWorkspaceRoute } from "@/components/workspace/workspace-route-loader";
import { getCreativeCheckpoint, getCreativeResumeStage } from "@/lib/creative-workflow";
import {
  recoverScriptDrafts,
  unsavedScriptDrafts,
  scriptDraftStorageKey,
} from "@/lib/project-drafts";
import type { JobProgressSnapshot, JobRecord, ProjectBundle } from "@/lib/types";
import { resolveWorkspaceRoute, workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useWorkspace } from "@/components/workspace/workspace-provider";

export function useProjectData(projectId: string, sessionId?: string) {
  const { setError, setNotice, refreshProjects } = useWorkspace();
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [activeJobId, setActiveJobId] = useState("");
  const [activeJobProjectId, setActiveJobProjectId] = useState("");
  const [activeEpisodeId, setActiveEpisodeId] = useState("");
  const [scriptDrafts, setScriptDrafts] = useState<Record<string, string>>({});
  const [draftProjectId, setDraftProjectId] = useState("");
  const [initialMessages, setInitialMessages] = useState<ChatMessage[]>([]);
  const router = useRouter();
  const loadProject = useCallback(async (id: string, signal?: AbortSignal) => {
    const next = await api<ProjectBundle>(`/api/projects/${id}`, { signal });
    signal?.throwIfAborted();
    setBundle((current) => (current?.id === id ? next : current));
    return next;
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const path = sessionId
      ? workspacePaths.discussion(projectId, sessionId)
      : workspacePaths.project(projectId);
    void loadWorkspaceRoute(resolveWorkspaceRoute(path), api, controller.signal)
      .then(({ project, redirectTo }) => {
        if (controller.signal.aborted) return;
        if (redirectTo) {
          router.replace(redirectTo, { scroll: false });
          return;
        }
        if (!project) return;
        setBundle(project);
        try {
          const recovered = recoverScriptDrafts(
            window.localStorage.getItem(scriptDraftStorageKey(project.id)),
            project.episodes,
          );
          setScriptDrafts(recovered);
          if (Object.keys(recovered).length)
            setNotice("已恢复本机未保存的剧本草稿，请检查后保存。");
        } catch {
          setScriptDrafts({});
          setNotice("浏览器无法读取草稿缓存，请及时保存剧本。");
        }
        setDraftProjectId(project.id);
        setInitialMessages(restoreChatMessages(project.chatMessages ?? []));
        setActiveEpisodeId(project.episodes[0]?.id ?? "");
        const running = project.jobs.find(
          (job) => job.status === "running" || job.status === "queued",
        );
        setActiveJobId(running?.id ?? "");
        setActiveJobProjectId(running?.projectId ?? "");
        setBusy(
          !running
            ? ""
            : running.kind === "creative"
              ? "generation"
              : running.kind === "video_render"
                ? "render"
                : "task",
        );
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "项目读取失败");
          router.replace(workspacePaths.projects);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId, sessionId, router, setError, setNotice]);
  useEffect(() => {
    if (!bundle || draftProjectId !== bundle.id) return;
    const drafts = unsavedScriptDrafts(scriptDrafts, bundle.episodes);
    try {
      const key = scriptDraftStorageKey(bundle.id);
      if (Object.keys(drafts).length) window.localStorage.setItem(key, JSON.stringify(drafts));
      else window.localStorage.removeItem(key);
    } catch {
      setNotice("浏览器无法缓存草稿，请及时点击保存。");
    }
    if (!Object.keys(drafts).length) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [bundle, draftProjectId, scriptDrafts, setNotice]);
  useEffect(() => {
    if (!activeJobId || !activeJobProjectId) return;
    const controller = new AbortController();
    let lastContentSync = 0;
    let stopped = false;
    let syncing = false;
    const jobProjectId = activeJobProjectId;
    const visibleProjectId = bundle?.id;
    let delay = 2_000;
    let timer: number | undefined;
    const poll = async () => {
      if (stopped || syncing) return;
      syncing = true;
      try {
        const job = await api<JobProgressSnapshot>(`/api/jobs/${activeJobId}?view=progress`, {
          signal: controller.signal,
        });
        if (stopped) return;
        const { latestEvent, ...jobFields } = job;
        setBundle((current) => {
          if (current?.id !== jobProjectId) return current;
          const existing = current.jobs.find((item) => item.id === job.id);
          const previousEvents = existing?.events ?? [];
          const events =
            latestEvent && !previousEvents.some((event) => event.id === latestEvent.id)
              ? [...previousEvents, latestEvent]
              : previousEvents;
          const updated: JobRecord = {
            ...existing,
            ...jobFields,
            payload: existing?.payload ?? null,
            workerId: null,
            events,
          };
          return {
            ...current,
            jobs: [updated, ...current.jobs.filter((item) => item.id !== updated.id)],
          };
        });
        if (job.status === "completed" || job.status === "failed") {
          if (visibleProjectId === jobProjectId) {
            if (job.status === "failed") setError(job.error || "任务失败");
            else setNotice("本阶段任务已完成，成果已保存。请在工作台查看下一步。");
          }
          await Promise.all([
            visibleProjectId === jobProjectId
              ? loadProject(jobProjectId, controller.signal)
              : Promise.resolve(),
            refreshProjects(),
          ]);
          if (stopped) return;
          stopped = true;
          if (timer) window.clearTimeout(timer);
          setActiveJobId((current) => (current === job.id ? "" : current));
          setActiveJobProjectId((current) => (current === jobProjectId ? "" : current));
          setBusy("");
          return;
        }
        if (visibleProjectId === jobProjectId && Date.now() - lastContentSync >= 6_000) {
          await loadProject(jobProjectId, controller.signal);
          lastContentSync = Date.now();
        }
        delay = 2_000;
      } catch (e) {
        delay = Math.min(12_000, Math.round(delay * 1.7));
        if (!stopped) setError(e instanceof Error ? e.message : "进度读取失败");
      } finally {
        syncing = false;
        if (!stopped) timer = window.setTimeout(() => void poll(), delay);
      }
    };
    void poll();
    return () => {
      stopped = true;
      controller.abort();
      if (timer) window.clearTimeout(timer);
    };
  }, [
    activeJobId,
    activeJobProjectId,
    bundle?.id,
    loadProject,
    refreshProjects,
    setError,
    setNotice,
  ]);

  const latestJob = bundle?.jobs[0];
  const latestCreativeJob = bundle?.jobs.find((job) => job.kind === "creative");
  const checkpoint = getCreativeCheckpoint(latestCreativeJob);
  const latestFailedResumeStage = latestCreativeJob
    ? getCreativeResumeStage(latestCreativeJob, bundle?.jobs)
    : null;

  return {
    bundle,
    setBundle,
    loading,
    busy,
    setBusy,
    activeJobId,
    setActiveJobId,
    activeJobProjectId,
    setActiveJobProjectId,
    activeEpisodeId,
    setActiveEpisodeId,
    scriptDrafts,
    setScriptDrafts,
    initialMessages,
    loadProject,
    latestJob,
    latestCreativeJob,
    checkpoint,
    latestFailedResumeStage,
  };
}
export type ProjectData = ReturnType<typeof useProjectData>;
