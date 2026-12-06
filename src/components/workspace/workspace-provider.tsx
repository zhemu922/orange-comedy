"use client";
import { api } from "@/components/client-api";
import { useNotificationChannel } from "@/components/ui/notifications";
import type { SkillDefinition } from "@/lib/skill-definition";
import type {
  CreativeSessionSummary,
  ProjectRecord,
  ProviderCapabilities as Providers,
} from "@/lib/types";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
const initialProviders: Providers = {
  text: false,
  image: false,
  video: false,
  ffmpeg: false,
  videoEngines: { comfyui: false, model: false },
};
function useWorkspaceState() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [trashedProjects, setTrashedProjects] = useState<ProjectRecord[]>([]);
  const [creativeSessions, setCreativeSessions] = useState<CreativeSessionSummary[]>([]);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [providers, setProviders] = useState(initialProviders);
  const [loading, setLoading] = useState(true);
  const { setNotice, setError } = useNotificationChannel();
  const [busySessionId, setBusySessionId] = useState("");
  const refreshProjects = useCallback(async (view: "active" | "trash" = "active") => {
    const result = await api<{ projects: ProjectRecord[] }>(
      `/api/projects${view === "trash" ? "?view=trash" : ""}`,
    );
    if (view === "trash") setTrashedProjects(result.projects);
    else setProjects(result.projects);
    return result.projects;
  }, []);
  const refreshCreativeSessions = useCallback(async () => {
    const result = await api<{ sessions: CreativeSessionSummary[] }>("/api/creative-chat/sessions");
    setCreativeSessions(result.sessions);
  }, []);
  const refreshProviders = useCallback(async () => {
    const result = await api<{ providers: Providers }>("/api/health");
    setProviders(result.providers);
    return result.providers;
  }, []);
  const refreshSkills = useCallback(async (signal?: AbortSignal) => {
    const result = await api<{ skills: SkillDefinition[] }>("/api/skills", { signal });
    if (signal?.aborted) return result.skills;
    setSkills(result.skills);
    return result.skills;
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const requests = [
      api<{ projects: ProjectRecord[] }>("/api/projects", options).then((result) => {
        if (!controller.signal.aborted) setProjects(result.projects);
      }),
      api<{ projects: ProjectRecord[] }>("/api/projects?view=trash", options).then((result) => {
        if (!controller.signal.aborted) setTrashedProjects(result.projects);
      }),
      api<{ sessions: CreativeSessionSummary[] }>("/api/creative-chat/sessions", options).then(
        (result) => {
          if (!controller.signal.aborted) setCreativeSessions(result.sessions);
        },
      ),
      api<{ providers: Providers }>("/api/health", options).then((result) => {
        if (!controller.signal.aborted) setProviders(result.providers);
      }),
    ];
    void Promise.allSettled(requests).then((results) => {
      if (controller.signal.aborted) return;
      const failed = results.find((result) => result.status === "rejected");
      if (failed?.status === "rejected")
        setError(failed.reason instanceof Error ? failed.reason.message : "工作区加载失败");
      setLoading(false);
    });
    return () => controller.abort();
  }, [setError]);
  return {
    projects,
    trashedProjects,
    creativeSessions,
    skills,
    setSkills,
    providers,
    loading,
    setNotice,
    setError,
    busySessionId,
    setBusySessionId,
    refreshProjects,
    refreshCreativeSessions,
    refreshProviders,
    refreshSkills,
  };
}
const WorkspaceContext = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const value = useWorkspaceState();
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace() {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("WorkspaceProvider is required");
  return value;
}
