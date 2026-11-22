"use client";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  BookOpen,
  Check,
  Clapperboard,
  Clock3,
  Film,
  ImagePlus,
  LoaderCircle,
  Menu,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Palette,
  Plus,
  RefreshCw,
  ScanEye,
  ScrollText,
  Sparkles,
  X,
  Settings2,
  Workflow,
  Server,
  MessageCircle,
  UserRound,
  Layers3,
  Trash2,
  ChevronRight,
} from "lucide-react";
import type {
  AssetRevisionRecord,
  AssetRevisionType,
  CharacterRecord,
  CreationSessionRecord,
  EpisodeRecord,
  JobProgressSnapshot,
  JobRecord,
  ProjectBundle,
  ProjectRecord,
  ShotRecord,
  StoryBible,
} from "@/lib/types";
import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";
import ModelSettingsPage from "@/components/model-settings-page";
import { restoreChatMessages } from "@/components/creative-chat-ui";
import { CreativeChatPanel } from "@/components/creative-project-chat";
import { HooksWorkspace, ScriptWorkspace, TextOverview } from "@/components/text-workspaces";
import {
  CharacterImageWorkspace,
  CharactersWorkspace,
  StoryboardWorkspace,
} from "@/components/project-asset-workspaces";
import { PreviewWorkspace } from "@/components/video-preview-workspace";
import { NewProjectForm, WorkflowWorkspace } from "@/components/creative-workspaces";
import SkillsWorkspace from "@/components/skills-workspace";
import { api } from "@/components/client-api";
import { formatDate, formatDuration, jobLabel } from "@/components/studio-utils";
import {
  ProjectHome,
  TrashWorkspace,
  Welcome,
  creationPresets,
} from "@/components/project-home-workspaces";
import type { CreationPresetId, HomeFilter, Providers } from "@/components/project-home-workspaces";
import type {
  AIEditCandidate,
  AIEditRequest,
  AIEditTarget,
  AIEditableKind,
  ChatMessage,
  ChatProcessStep,
  CreationPlan,
  CreativeChatStreamEvent,
  CreativeResearchData,
} from "@/components/studio-types";

type StudioModule = "projects" | "skills" | "models" | "trash";
type ProjectContentTab = "text" | "image" | "video";
type TextWorkspaceSection = "story" | "characters" | "hooks" | "script";
type SettingsTab =
  | "text"
  | "image"
  | "video"
  | "vendors"
  | "catalog"
  | "assignments"
  | "comfyui"
  | "logs";
const aiEditableFields: Record<AIEditableKind, Array<{ key: string; label: string }>> = {
  storyBible: [
    { key: "logline", label: "故事梗概" },
    { key: "world", label: "世界设定" },
    { key: "seasonArc", label: "整季故事线" },
    { key: "visualContract", label: "视觉规则" },
    { key: "audience", label: "目标受众" },
  ],
  episode: [
    { key: "title", label: "分集标题" },
    { key: "outline", label: "分集大纲" },
    { key: "hook", label: "开场钩子" },
    { key: "foreshadowing", label: "伏笔与回收" },
    { key: "cliffhanger", label: "集尾悬念" },
    { key: "script", label: "完整剧本" },
  ],
  character: [
    { key: "name", label: "人物名称" },
    { key: "role", label: "剧情身份" },
    { key: "age", label: "年龄" },
    { key: "description", label: "人物简介" },
    { key: "personality", label: "性格关键词" },
    { key: "motivation", label: "人物动机" },
    { key: "visualDescription", label: "稳定外观合同" },
    { key: "turnaroundPrompt", label: "三视图提示词" },
    { key: "voice", label: "声音设定" },
    { key: "palette", label: "主辅色" },
    { key: "costume", label: "服装设定" },
    { key: "negativePrompt", label: "角色图排除项" },
  ],
  shot: [
    { key: "sceneTitle", label: "场景标题" },
    { key: "description", label: "镜头说明" },
    { key: "action", label: "画面动作" },
    { key: "composition", label: "构图" },
    { key: "camera", label: "机位 / 运镜" },
    { key: "dialogue", label: "对白" },
    { key: "sound", label: "声音设计" },
    { key: "imagePrompt", label: "图片提示词" },
    { key: "videoPrompt", label: "视频提示词" },
    { key: "duration", label: "镜头时长（秒）" },
  ],
};
const ACTIVE_PROJECT_STORAGE_KEY = "orange-comedy:active-project";
const CREATION_SESSION_STORAGE_KEY = "orange-comedy:creation-session";

const initialProviders: Providers = {
  text: false,
  image: false,
  video: false,
  ffmpeg: false,
  videoEngines: { comfyui: false, model: false },
};

async function streamApi<T>(
  url: string,
  init: RequestInit,
  onEvent: (event: CreativeChatStreamEvent) => void,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...init.headers },
  });
  if (!response.ok) {
    const result = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      kind?: string;
    };
    const error = new Error(result.error || `请求失败 (${response.status})`) as Error & {
      code?: string;
      kind?: string;
    };
    error.code = result.code;
    error.kind = result.kind;
    throw error;
  }
  if (!response.body) throw new Error("服务器没有建立 SSE 数据流。");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;
  let ended = false;
  function consumeFrame(frame: string) {
    let type = "message";
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) type = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!data.length) return;
    const payload = JSON.parse(data.join("\n")) as Record<string, unknown>;
    const event = { type, ...payload } as CreativeChatStreamEvent;
    onEvent(event);
    if (type === "result") result = payload.result as T;
    if (type === "error")
      throw new Error(typeof payload.error === "string" ? payload.error : "AI 对话失败。");
    if (type === "done") ended = true;
  }
  try {
    while (!ended) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done }).replace(/\r\n/g, "\n");
      let split = buffer.indexOf("\n\n");
      while (split !== -1) {
        const frame = buffer.slice(0, split);
        buffer = buffer.slice(split + 2);
        consumeFrame(frame);
        split = buffer.indexOf("\n\n");
      }
      if (done) break;
    }
    if (buffer.trim()) consumeFrame(buffer);
  } finally {
    if (!ended) await reader.cancel().catch(() => undefined);
  }
  if (!ended || result === undefined) throw new Error("SSE 连接意外结束，没有收到完整回复。");
  return result;
}

function mergeChatProcess(
  current: ChatProcessStep[],
  event: CreativeChatStreamEvent,
): ChatProcessStep[] {
  if (event.type === "tool" && event.id && event.name) {
    const labels: Record<string, string> = {
      web_search: "联网搜索",
      search_trending_content: "搜索热门选题",
      fetch_webpage: "读取网页",
      fetchBaiduRealtimeHotList: "读取百度实时榜",
      create_project: "创建项目并启动创作",
    };
    const status =
      event.action === "completed" ? "completed" : event.action === "failed" ? "failed" : "running";
    const next: ChatProcessStep = {
      id: event.id,
      title: labels[event.name] ?? event.name,
      detail: event.detail ?? "正在执行工具。",
      status,
      toolName: event.name,
    };
    const index = current.findIndex((step) => step.id === next.id);
    return index < 0
      ? [...current, next]
      : current.map((step, itemIndex) => (itemIndex === index ? next : step));
  }
  if (event.type !== "step" || !event.id || !event.title) return current;
  const next: ChatProcessStep = {
    id: event.id,
    title: event.title,
    detail: event.detail ?? "",
    status: event.status ?? "running",
    toolName: event.toolName,
  };
  const index = current.findIndex((step) => step.id === next.id);
  if (index < 0) return [...current, next];
  return current.map((step, itemIndex) => (itemIndex === index ? next : step));
}

function updateChatProcess(
  ref: { current: ChatProcessStep[] },
  setSteps: (steps: ChatProcessStep[]) => void,
  event: CreativeChatStreamEvent,
) {
  const next = mergeChatProcess(ref.current, event);
  ref.current = next;
  setSteps(next);
}

export default function Studio() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [trashedProjects, setTrashedProjects] = useState<ProjectRecord[]>([]);
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [providers, setProviders] = useState(initialProviders);
  const [studioModule, setStudioModule] = useState<StudioModule>("projects");
  const [projectContentTab, setProjectContentTab] = useState<ProjectContentTab>("text");
  const [textWorkspaceSection, setTextWorkspaceSection] = useState<TextWorkspaceSection>("story");
  const [projectChatOpen, setProjectChatOpen] = useState(false);
  const [projectChatTarget, setProjectChatTarget] = useState("故事大纲");
  const [aiEditTarget, setAIEditTarget] = useState<AIEditTarget | null>(null);
  const [aiEditField, setAIEditField] = useState("");
  const [aiEditCandidate, setAIEditCandidate] = useState<AIEditCandidate | null>(null);
  const [modelTab, setModelTab] = useState<SettingsTab>("vendors");
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const projectContentScrollRef = useRef<HTMLDivElement>(null);
  const scriptSectionRef = useRef<HTMLDivElement>(null);
  const textWorkspaceDetailRef = useRef<HTMLDivElement>(null);
  const traceSectionRef = useRef<HTMLDivElement>(null);
  const [traceSectionOpen, setTraceSectionOpen] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [creationPreset, setCreationPreset] = useState<CreationPresetId | "">("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [activeJobId, setActiveJobId] = useState("");
  const [activeJobProjectId, setActiveJobProjectId] = useState("");
  const [activeEpisodeId, setActiveEpisodeId] = useState("");
  const [scriptDrafts, setScriptDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const [projectQuery, setProjectQuery] = useState("");
  const [homeFilter, setHomeFilter] = useState<HomeFilter>("all");
  const [creationChat, setCreationChat] = useState<ChatMessage[]>([]);
  const creationSessionReadyRef = useRef<Promise<unknown> | null>(null);
  const [creationProcessSteps, setCreationProcessSteps] = useState<ChatProcessStep[]>([]);
  const [creationPendingLabel, setCreationPendingLabel] = useState("AI 创作助手");
  const creationProcessRef = useRef<ChatProcessStep[]>([]);
  const [creationPlan, setCreationPlan] = useState<CreationPlan | null>(null);
  const [creationSessionId, setCreationSessionId] = useState("");
  const [creationChatInput, setCreationChatInput] = useState("");
  const [creationChatBusy, setCreationChatBusy] = useState(false);
  const [creationLiveReply, setCreationLiveReply] = useState("");
  const [projectChat, setProjectChat] = useState<ChatMessage[]>([]);
  const [projectProcessSteps, setProjectProcessSteps] = useState<ChatProcessStep[]>([]);
  const [projectChatPendingLabel, setProjectChatPendingLabel] = useState("AI 创作助手");
  const projectProcessRef = useRef<ChatProcessStep[]>([]);
  const [projectChatInput, setProjectChatInput] = useState("");
  const [projectChatBusy, setProjectChatBusy] = useState(false);
  const [projectLiveReply, setProjectLiveReply] = useState("");

  useEffect(() => {
    if (!projectChatOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setProjectChatOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [projectChatOpen]);

  const refreshProjects = useCallback(async (view: "active" | "trash" = "active") => {
    const result = await api<{ projects: ProjectRecord[] }>(
      `/api/projects${view === "trash" ? "?view=trash" : ""}`,
    );
    if (view === "trash") setTrashedProjects(result.projects);
    else setProjects(result.projects);
    return result.projects;
  }, []);

  const loadProject = useCallback(async (id: string) => {
    const next = await api<ProjectBundle>(`/api/projects/${id}`);
    setBundle(next);
    setActiveEpisodeId((current) =>
      next.episodes.some((item) => item.id === current) ? current : (next.episodes[0]?.id ?? ""),
    );
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ projects: ProjectRecord[] }>("/api/projects"),
      api<{ projects: ProjectRecord[] }>("/api/projects?view=trash"),
      api<{ providers: Providers }>("/api/health"),
      api<{ skills: SkillDefinition[] }>("/api/skills"),
    ])
      .then(([projectResult, trashResult, health, skillResult]) => {
        if (cancelled) return;
        setProjects(projectResult.projects);
        setTrashedProjects(trashResult.projects);
        setProviders(health.providers);
        setSkills(skillResult.skills);
        const savedProjectId = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
        if (
          savedProjectId &&
          projectResult.projects.some((project) => project.id === savedProjectId)
        ) {
          void loadProject(savedProjectId)
            .then((next) => {
              if (cancelled) return;
              setProjectChat(restoreChatMessages(next.chatMessages ?? []));
              resumeProjectJob(next);
            })
            .catch((e) => {
              if (!cancelled) setError(e instanceof Error ? e.message : "项目恢复失败");
            })
            .finally(() => {
              if (!cancelled) setLoading(false);
            });
        } else {
          if (savedProjectId) window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
          const savedSessionId = window.localStorage.getItem(CREATION_SESSION_STORAGE_KEY);
          if (!savedSessionId) setLoading(false);
          else
            void api<{ session: CreationSessionRecord }>(
              `/api/creative-chat/session?sessionId=${encodeURIComponent(savedSessionId)}`,
            )
              .then(({ session }) => {
                if (cancelled) return;
                if (
                  session.status === "created" &&
                  session.projectId &&
                  projectResult.projects.some((project) => project.id === session.projectId)
                ) {
                  window.localStorage.removeItem(CREATION_SESSION_STORAGE_KEY);
                  window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, session.projectId);
                  return loadProject(session.projectId)
                    .then((next) => {
                      if (cancelled) return;
                      setProjectChat(restoreChatMessages(next.chatMessages ?? []));
                      resumeProjectJob(next);
                    })
                    .catch((e) => {
                      if (!cancelled) setError(e instanceof Error ? e.message : "项目恢复失败");
                    });
                  return;
                }
                if (session.status === "draft") {
                  setCreationSessionId(session.id);
                  setCreationPreset((session.presetId ?? "") as CreationPresetId | "");
                  setCreationPlan(session.currentDraft as CreationPlan | null);
                  setCreationChat(restoreChatMessages(session.messages));
                  setShowNew(true);
                } else window.localStorage.removeItem(CREATION_SESSION_STORAGE_KEY);
              })
              .catch(() => {
                if (!cancelled) window.localStorage.removeItem(CREATION_SESSION_STORAGE_KEY);
              })
              .finally(() => {
                if (!cancelled) setLoading(false);
              });
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e.message);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadProject]);

  useEffect(() => {
    if (!showNew || !creationSessionId || creationChatBusy || creationChat.at(-1)?.role !== "user")
      return;
    let stopped = false;
    let syncing = false;
    const syncSession = async () => {
      if (syncing) return;
      syncing = true;
      try {
        const { session } = await api<{ session: CreationSessionRecord }>(
          `/api/creative-chat/session?sessionId=${encodeURIComponent(creationSessionId)}`,
        );
        if (stopped) return;
        if (session.status === "created" && session.projectId) {
          const projectExists = projects.some((project) => project.id === session.projectId);
          if (!projectExists) await refreshProjects();
          if (stopped) return;
          window.localStorage.removeItem(CREATION_SESSION_STORAGE_KEY);
          window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, session.projectId);
          setShowNew(false);
          setCreationSessionId("");
          setStudioModule("projects");
          const next = await loadProject(session.projectId);
          if (stopped) return;
          setProjectChat(restoreChatMessages(next.chatMessages ?? []));
          resumeProjectJob(next);
          return;
        }
        const latestMessage = session.messages.at(-1);
        if (session.status === "draft" && latestMessage?.role === "assistant") {
          setCreationChat(restoreChatMessages(session.messages));
          setCreationPlan(session.currentDraft as CreationPlan | null);
        }
      } catch {
        // Keep the restored draft visible; a transient sync failure should not replace the conversation.
      } finally {
        syncing = false;
      }
    };
    void syncSession();
    const timer = window.setInterval(() => {
      void syncSession();
    }, 2_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [
    creationChat,
    creationChatBusy,
    creationSessionId,
    loadProject,
    projects,
    refreshProjects,
    showNew,
  ]);

  useEffect(() => {
    if (!activeJobId || !activeJobProjectId) return;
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
        const job = await api<JobProgressSnapshot>(`/api/jobs/${activeJobId}?view=progress`);
        if (stopped) return;
        const { latestEvent, ...jobFields } = job;
        setBundle((current) => {
          if (current?.id !== jobProjectId) return current;
          const existing = current.jobs.find((item) => item.id === job.id) ?? current.jobs[0];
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
          stopped = true;
          if (timer) window.clearTimeout(timer);
          if (visibleProjectId === jobProjectId) await loadProject(jobProjectId);
          await refreshProjects();
          setActiveJobId((current) => (current === job.id ? "" : current));
          setActiveJobProjectId((current) => (current === jobProjectId ? "" : current));
          setBusy("");
          if (visibleProjectId === jobProjectId) {
            if (job.status === "failed") setError(job.error || "任务失败");
            else setNotice("任务已完成，内容已保存到项目。");
          }
          return;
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
      if (timer) window.clearTimeout(timer);
    };
  }, [activeJobId, activeJobProjectId, bundle?.id, loadProject, refreshProjects]);

  const latestJob = bundle?.jobs[0];
  const latestFailedResumeStage =
    latestJob?.kind === "creative" && latestJob.status === "failed"
      ? [...latestJob.events]
          .reverse()
          .find(
            (event) =>
              event.status === "running" &&
              ["screenwriter", "storyboard_director", "continuity_editor"].includes(event.stage),
          )?.stage
      : undefined;
  const activeEpisode = useMemo(
    () =>
      bundle?.episodes.find((item) => item.id === activeEpisodeId) ?? bundle?.episodes[0] ?? null,
    [bundle, activeEpisodeId],
  );
  const visibleProjects = useMemo(
    () =>
      projects.filter((project) => {
        const matchesQuery = `${project.title} ${project.direction} ${project.genre}`
          .toLocaleLowerCase()
          .includes(projectQuery.trim().toLocaleLowerCase());
        return matchesQuery && (homeFilter === "all" || project.status === homeFilter);
      }),
    [projects, projectQuery, homeFilter],
  );
  const scriptCount = bundle?.episodes.filter((episode) => episode.script.trim()).length ?? 0;
  const textSectionItems: Array<{
    id: TextWorkspaceSection;
    title: string;
    description: string;
    meta: string;
    icon: typeof BookOpen;
  }> = bundle
    ? [
        {
          id: "story",
          title: "故事大纲",
          description: "梗概、整季走线与分集大纲",
          meta: `${bundle.episodes.length} 集`,
          icon: BookOpen,
        },
        {
          id: "characters",
          title: "人物档案",
          description: "主角配角、动机与关系",
          meta: `${bundle.characters.length} 位`,
          icon: Palette,
        },
        {
          id: "hooks",
          title: "钩子与伏笔",
          description: "开场抓点、线索回收、集尾悬念",
          meta: "故事节奏",
          icon: Sparkles,
        },
        {
          id: "script",
          title: "分集剧本",
          description: "按集编写、保存与修订",
          meta: `${scriptCount} / ${bundle.episodes.length} 集`,
          icon: ScrollText,
        },
      ]
    : [];
  function openScriptForEpisode(episodeId: string) {
    setActiveEpisodeId(episodeId);
    setProjectContentTab("text");
    setTextWorkspaceSection("script");
    const episode = bundle?.episodes.find((item) => item.id === episodeId);
    setProjectChatTarget(episode ? `分集剧本 · 第 ${episode.number} 集` : "分集剧本");
    window.requestAnimationFrame(() => {
      scriptSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function openTextSection(section: TextWorkspaceSection) {
    setProjectContentTab("text");
    setTextWorkspaceSection(section);
    setProjectChatTarget(
      section === "story"
        ? "文本创作 · 故事大纲"
        : section === "characters"
          ? "文本创作 · 人物档案"
          : section === "hooks"
            ? "文本创作 · 钩子与伏笔"
            : "文本创作 · 分集剧本",
    );
    window.requestAnimationFrame(() =>
      projectContentScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }),
    );
  }

  function openAIEdit(request: AIEditRequest) {
    if (!bundle) return;
    let asset: Record<string, string> | undefined;
    if (request.kind === "storyBible") {
      if (request.assetId !== bundle.id) return;
      const bible = bundle.storyBible ?? {
        logline: bundle.direction,
        world: "",
        seasonArc: "",
        visualContract: bundle.visualStyle,
        audience: "",
      };
      asset = { ...bible };
    } else if (request.kind === "episode") {
      const episode = bundle.episodes.find((item) => item.id === request.assetId);
      if (!episode) return;
      asset = {
        title: episode.title,
        outline: episode.outline,
        hook: episode.hook,
        foreshadowing: episode.foreshadowing ?? "",
        cliffhanger: episode.cliffhanger,
        script: episode.script,
      };
    } else if (request.kind === "character") {
      const character = bundle.characters.find((item) => item.id === request.assetId);
      if (!character) return;
      asset = Object.fromEntries(
        aiEditableFields.character.map(({ key }) => [
          key,
          String(character[key as keyof CharacterRecord] ?? ""),
        ]),
      ) as Record<string, string>;
    } else {
      const shot = bundle.shots.find((item) => item.id === request.assetId);
      if (!shot) return;
      asset = Object.fromEntries(
        aiEditableFields.shot.map(({ key }) => [key, String(shot[key as keyof ShotRecord] ?? "")]),
      ) as Record<string, string>;
    }
    if (request.currentValues)
      asset = {
        ...asset,
        ...Object.fromEntries(
          Object.entries(request.currentValues).map(([key, value]) => [key, String(value)]),
        ),
      };
    const fields = aiEditableFields[request.kind]
      .filter(({ key }) => !request.field || key === request.field)
      .map(({ key, label }) => ({ key, label, value: asset?.[key] ?? "" }));
    if (!fields.length) return;
    const assetTarget = `${request.kind}:${request.assetId}:`;
    const restoredCandidate = [...projectChat]
      .reverse()
      .find(
        (message) =>
          message.role === "assistant" &&
          message.target?.startsWith(assetTarget) &&
          message.candidate,
      )?.candidate;
    const restoredField =
      restoredCandidate && fields.find(({ key }) => key === restoredCandidate.field);
    const candidate =
      restoredField && restoredCandidate && restoredField.value !== restoredCandidate.value
        ? restoredCandidate
        : null;
    setAIEditTarget({ ...request, fields });
    setAIEditField(request.field ?? candidate?.field ?? fields[0].key);
    setAIEditCandidate(candidate);
    setProjectChatTarget(request.title);
    setProjectChatInput("");
    setProjectChatOpen(true);
  }

  function selectAIEditField(field: string) {
    setAIEditField(field);
    if (!aiEditTarget) {
      setAIEditCandidate(null);
      return;
    }
    const target = `${aiEditTarget.kind}:${aiEditTarget.assetId}:${field}`;
    const candidate = [...projectChat]
      .reverse()
      .find(
        (message) => message.role === "assistant" && message.target === target && message.candidate,
      )?.candidate;
    const currentValue = aiEditTarget.fields.find((item) => item.key === field)?.value;
    setAIEditCandidate(candidate && candidate.value !== currentValue ? candidate : null);
  }

  async function applyAIEditCandidate() {
    if (!bundle || !aiEditTarget || !aiEditCandidate) return;
    const { kind, assetId } = aiEditTarget;
    const { field } = aiEditCandidate;
    let { value } = aiEditCandidate;
    if (kind === "shot" && field === "duration") {
      const duration = Number(value);
      if (!Number.isInteger(duration) || duration < 2 || duration > 15) {
        setError("镜头时长需为 2–15 秒的整数。");
        return;
      }
      value = String(duration);
    }
    let applied = false;
    if (aiEditTarget.onApply) {
      try {
        applied = (await aiEditTarget.onApply(field, value)) !== false;
      } catch (error) {
        setError(error instanceof Error ? error.message : "AI 修改保存失败");
      }
    } else if (kind === "storyBible") {
      const current = bundle.storyBible ?? {
        logline: bundle.direction,
        world: "",
        seasonArc: "",
        visualContract: bundle.visualStyle,
        audience: "",
      };
      applied = await saveStoryBible({ ...current, [field]: value });
    } else if (kind === "character") {
      applied = await saveCharacter(assetId, { [field]: value } as Partial<CharacterRecord>);
    } else if (kind === "shot") {
      applied = await saveShot(assetId, {
        [field]: field === "duration" ? Number(value) : value,
      } as Partial<ShotRecord>);
    } else {
      const episode = bundle.episodes.find((item) => item.id === assetId);
      if (!episode) return;
      setBusy(`ai-apply-${assetId}`);
      try {
        await api(`/api/episodes/${assetId}`, {
          method: "PATCH",
          body: JSON.stringify({ [field]: value }),
        });
        await loadProject(bundle.id);
        setScriptDrafts((current) => {
          const next = { ...current };
          delete next[assetId];
          return next;
        });
        setNotice(
          `${aiEditableFields.episode.find((item) => item.key === field)?.label ?? "分集内容"}已应用并保存。`,
        );
        applied = true;
      } catch (error) {
        setError(error instanceof Error ? error.message : "分集内容保存失败");
      } finally {
        setBusy("");
      }
    }
    if (applied) {
      setProjectChatOpen(false);
      setAIEditTarget(null);
      setAIEditCandidate(null);
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `已将「${aiEditableFields[kind].find((item) => item.key === field)?.label ?? field}」修改保存到项目。`,
        },
      ]);
    }
  }

  function selectProjectContentTab(value: string) {
    const tab = value as ProjectContentTab;
    setProjectContentTab(tab);
    setProjectChatTarget(tab === "text" ? "文本创作" : tab === "image" ? "图片生成" : "视频生成");
  }

  function openExecutionDetails() {
    setProjectChatTarget("AI 执行记录");
    window.requestAnimationFrame(() => {
      if (traceSectionRef.current) {
        setTraceSectionOpen(true);
        traceSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  function openSettings(nextTab: SettingsTab = "text") {
    const modelKind = nextTab === "text" || nextTab === "image" || nextTab === "video";
    const connected =
      nextTab === "text"
        ? providers.text
        : nextTab === "image"
          ? providers.image
          : nextTab === "video"
            ? providers.video
            : true;
    const destination = modelKind && !connected ? "vendors" : nextTab;
    const nextModelTab: SettingsTab =
      destination === "text" || destination === "image" || destination === "video"
        ? "assignments"
        : destination;
    setModelTab(nextModelTab);
    setStudioModule("models");
    setMobileNav(false);
  }

  // The studio keeps one scroll container for all modules. Reset it whenever
  // a user enters or switches inside the model center; otherwise a previous
  // project scroll position can reopen the model page halfway down, which
  // makes the title and controls look detached from the content.
  useEffect(() => {
    if (studioModule === "models") contentScrollRef.current?.scrollTo({ top: 0, left: 0 });
  }, [studioModule, modelTab]);

  useEffect(() => {
    projectContentScrollRef.current?.scrollTo({ top: 0, left: 0 });
  }, [projectContentTab, bundle?.id]);

  function handleMissingModel(error: unknown): boolean {
    const modelError = error as Error & { code?: string; kind?: string };
    if (modelError?.code !== "MODEL_NOT_ASSIGNED") return false;
    setModelTab("assignments");
    setStudioModule("models");
    setMobileNav(false);
    return true;
  }

  function resumeProjectJob(next: ProjectBundle) {
    const runningJob = next.jobs.find((job) => job.status === "running" || job.status === "queued");
    setActiveJobId(runningJob?.id ?? "");
    setActiveJobProjectId(runningJob?.projectId ?? "");
    setBusy(
      !runningJob
        ? ""
        : runningJob.kind === "creative"
          ? "generation"
          : runningJob.kind === "video_render"
            ? "render"
            : "task",
    );
  }

  function selectProject(project: ProjectRecord) {
    setStudioModule("projects");
    setShowNew(false);
    setNotice("");
    setError("");
    setProjectContentTab("text");
    setProjectChatOpen(false);
    setProjectChatTarget("故事大纲");
    setAIEditTarget(null);
    setAIEditCandidate(null);
    setProjectChat([]);
    setProjectProcessSteps([]);
    projectProcessRef.current = [];
    setProjectChatInput("");
    setProjectLiveReply("");
    window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, project.id);
    void loadProject(project.id)
      .then((next) => {
        setProjectChat(restoreChatMessages(next.chatMessages ?? []));
        resumeProjectJob(next);
      })
      .catch((e) => setError(e.message));
    setMobileNav(false);
  }

  function startNewProject(preset?: CreationPresetId) {
    window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    setStudioModule("projects");
    setBundle(null);
    setProjectChatOpen(false);
    setAIEditTarget(null);
    setAIEditCandidate(null);
    setCreationPreset(preset ?? "");
    const sessionId = window.crypto.randomUUID();
    setCreationSessionId(sessionId);
    window.localStorage.setItem(CREATION_SESSION_STORAGE_KEY, sessionId);
    setShowNew(true);
    setCreationPlan(null);
    setCreationLiveReply("");
    const selectedPreset = creationPresets.find((item) => item.id === preset);
    const greeting: ChatMessage = {
      role: "assistant",
      text: selectedPreset
        ? `我已经载入「${selectedPreset.label}」的创作方向。先不用填写表单，我会一步一步和你确认：主角、核心冲突、世界规则、节奏和集数。你可以直接修改或回答我的问题。\n\n当前灵感是：${selectedPreset.direction}\n\n你想保留这个方向，还是先调整主角和冲突？`
        : "我们先只聊故事，不需要填写复杂表单。你可以直接说灵感，也可以让我搜索近期热门短剧、网络小说或创作话题，找故事方向。题材、人物、集数和视觉方向都会在对话里逐步确认。",
      quickReplies: selectedPreset
        ? ["搜索这个题材的近期热门趋势", "保留这个方向", "调整主角或核心冲突"]
        : ["搜索热门短剧 / 漫剧选题", "搜索热门网络小说题材", "我有一个故事灵感"],
    };
    setCreationChat([greeting]);
    creationSessionReadyRef.current = api<{ session: CreationSessionRecord }>(
      "/api/creative-chat/session",
      {
        method: "POST",
        body: JSON.stringify({
          id: sessionId,
          presetId: preset ?? null,
          currentDraft: null,
          greeting,
        }),
      },
    );
    void creationSessionReadyRef.current.catch((e) =>
      setError(e instanceof Error ? e.message : "创作会话保存失败"),
    );
    setCreationProcessSteps([]);
    creationProcessRef.current = [];
    setCreationChatInput("");
    setMobileNav(false);
  }

  async function openCreatedProject(projectId: string, jobId: string) {
    setStudioModule("projects");
    setShowNew(false);
    setBundle(null);
    setProjectContentTab("text");
    setProjectChatOpen(false);
    setProjectChatTarget("故事大纲");
    setAIEditTarget(null);
    setAIEditCandidate(null);
    setProjectChat([]);
    setProjectChatInput("");
    setProjectProcessSteps([]);
    projectProcessRef.current = [];
    setProjectLiveReply("");
    setActiveJobId(jobId);
    setActiveJobProjectId(projectId);
    setBusy("generation");
    setError("");
    creationSessionReadyRef.current = null;
    window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
    window.localStorage.removeItem(CREATION_SESSION_STORAGE_KEY);
    setCreationSessionId("");
    await refreshProjects();
    const next = await loadProject(projectId);
    setProjectChat(restoreChatMessages(next.chatMessages));
    setNotice("项目已创建，剧本、人物与分镜生成任务已启动。运行步骤会保留在这条对话下方。");
  }

  async function sendCreationChat(message?: string) {
    const requestedText = (message ?? creationChatInput).trim();
    const text =
      requestedText === "重试本轮"
        ? ([...creationChat].reverse().find((item) => item.role === "user")?.text ?? "")
        : requestedText;
    const retrying = requestedText === "重试本轮";
    if (!text || creationChatBusy) return;
    setCreationPendingLabel("AI 创作助手");
    if (!retrying) setCreationChat((current) => [...current, { role: "user", text }]);
    setCreationChatInput("");
    setCreationChatBusy(true);
    creationProcessRef.current = [];
    setCreationProcessSteps([]);
    setCreationLiveReply("");
    setError("");
    try {
      await creationSessionReadyRef.current;
      const result = await streamApi<{
        reply: string;
        draft: CreationPlan;
        readyToCreate: boolean;
        awaitingConfirmation?: boolean;
        sessionId?: string;
        projectCreated?: { projectId: string; jobId: string; title: string } | null;
        agentLabel?: string;
        showPlan?: boolean;
        research?: CreativeResearchData;
      }>(
        "/api/creative-chat",
        {
          method: "POST",
          body: JSON.stringify({
            sessionId: creationSessionId,
            message: text,
            history: creationChat,
            currentDraft: creationPlan,
            retry: retrying,
          }),
        },
        (event) => {
          if (event.type === "intent" && event.agentLabel)
            setCreationPendingLabel(event.agentLabel);
          if (event.type === "session" && typeof event.sessionId === "string") {
            setCreationSessionId(event.sessionId);
            window.localStorage.setItem(CREATION_SESSION_STORAGE_KEY, event.sessionId);
          }
          updateChatProcess(creationProcessRef, setCreationProcessSteps, event);
          if (event.type === "delta" && event.text)
            setCreationLiveReply((current) => current + event.text);
          if (event.type === "delta_reset") setCreationLiveReply("");
        },
      );
      const previousMessages = result.projectCreated
        ? creationChat.map((item) => ({ ...item, quickReplies: undefined }))
        : creationChat;
      const hasStoryDraft =
        result.draft.direction.trim().length >= 24 &&
        Boolean(result.draft.title || result.draft.genre);
      const conversation = [
        ...previousMessages,
        ...(retrying ? [] : [{ role: "user" as const, text }]),
        {
          role: "assistant" as const,
          text: result.reply,
          processSteps: creationProcessRef.current,
          agentLabel: result.agentLabel,
          research: result.research,
          plan:
            result.showPlan === false
              ? undefined
              : hasStoryDraft || result.awaitingConfirmation || result.projectCreated
                ? result.draft
                : undefined,
          quickReplies: result.awaitingConfirmation
            ? ["确认开始创作", "我想再调整一下"]
            : undefined,
        },
      ];
      setCreationChat(conversation);
      setCreationLiveReply("");
      setCreationPlan(result.draft);
      if (result.sessionId) setCreationSessionId(result.sessionId);
      if (result.projectCreated)
        await openCreatedProject(result.projectCreated.projectId, result.projectCreated.jobId);
    } catch (e) {
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setCreationLiveReply("");
      setError(message);
      setCreationChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `这次没有完成：${message}`,
          processSteps: creationProcessRef.current,
          quickReplies: ["重试本轮"],
        },
      ]);
    } finally {
      setCreationChatBusy(false);
    }
  }

  async function sendProjectChat(message?: string) {
    if (!bundle) return;
    const requestedText = (message ?? projectChatInput).trim();
    const retrying = requestedText === "重试本轮";
    const text = retrying
      ? ([...projectChat]
          .reverse()
          .find(
            (item) =>
              item.role === "user" &&
              (!aiEditTarget ||
                item.target === `${aiEditTarget.kind}:${aiEditTarget.assetId}:${aiEditField}`),
          )?.text ?? "")
      : requestedText;
    if (!text || projectChatBusy) return;
    setProjectChatPendingLabel(aiEditTarget ? "AI 字段修改助手" : "AI 创作助手");
    if (aiEditTarget) {
      if (text.length < 4) {
        setError("请至少输入 4 个字符的具体修改要求。");
        return;
      }
      const selectedField = aiEditTarget.fields.find((field) => field.key === aiEditField);
      if (!selectedField) {
        setError("请先选择要调整的字段。");
        return;
      }
      const target = `${aiEditTarget.kind}:${aiEditTarget.assetId}:${selectedField.key}`;
      if (!retrying) setProjectChat((current) => [...current, { role: "user", text, target }]);
      setProjectChatInput("");
      setProjectChatBusy(true);
      setAIEditCandidate(null);
      setError("");
      projectProcessRef.current = [
        {
          id: "selected-field",
          title: "读取选中内容",
          detail: `${aiEditTarget.title} · ${selectedField.label}`,
          status: "completed",
        },
        {
          id: "field-revision",
          title: "生成字段修改稿",
          detail: "正在结合项目上下文生成候选内容。",
          status: "running",
        },
      ];
      setProjectProcessSteps(projectProcessRef.current);
      try {
        const currentValue =
          aiEditCandidate?.field === selectedField.key
            ? aiEditCandidate.value
            : selectedField.value;
        const result = await streamApi<{ candidate: string; notes: string; agentLabel?: string }>(
          `/api/projects/${bundle.id}/revise-field`,
          {
            method: "POST",
            body: JSON.stringify({
              kind: aiEditTarget.kind,
              assetId: aiEditTarget.assetId,
              field: selectedField.key,
              currentValue,
              instruction: text,
              retry: retrying,
            }),
          },
          (event) => {
            if (event.type === "intent" && event.agentLabel)
              setProjectChatPendingLabel(event.agentLabel);
            updateChatProcess(projectProcessRef, setProjectProcessSteps, event);
            if (event.type === "delta" && event.text)
              setProjectLiveReply((current) => current + event.text);
            if (event.type === "delta_reset") setProjectLiveReply("");
          },
        );
        setProjectLiveReply("");
        setAIEditCandidate({
          field: selectedField.key,
          value: result.candidate,
          notes: result.notes,
        });
        setProjectChat((current) => [
          ...current,
          {
            role: "assistant",
            text: result.notes || `已为「${selectedField.label}」生成候选修改稿，请检查后再应用。`,
            target,
            candidate: {
              field: selectedField.key,
              value: result.candidate,
              notes: result.notes || "请检查候选稿，确认后应用。",
            },
            processSteps: projectProcessRef.current,
            agentLabel: result.agentLabel,
          },
        ]);
      } catch (error) {
        const messageText = error instanceof Error ? error.message : "AI 修改失败";
        setProjectLiveReply("");
        setError(messageText);
        setProjectProcessSteps((current) =>
          current.map((step) =>
            step.status === "running" ? { ...step, status: "failed", detail: messageText } : step,
          ),
        );
        setProjectChat((current) => [
          ...current,
          {
            role: "assistant",
            text: `这次没有生成修改稿：${messageText}`,
            target,
            processSteps: projectProcessRef.current,
            quickReplies: ["重试本轮"],
          },
        ]);
      } finally {
        setProjectChatBusy(false);
      }
      return;
    }
    if (!retrying) setProjectChat((current) => [...current, { role: "user", text }]);
    setProjectChatInput("");
    setProjectChatBusy(true);
    projectProcessRef.current = [];
    setProjectProcessSteps([]);
    setProjectLiveReply("");
    setError("");
    try {
      const result = await streamApi<{ reply: string; agentLabel?: string }>(
        `/api/projects/${bundle.id}/creative-chat`,
        {
          method: "POST",
          body: JSON.stringify({
            message: text,
            history: projectChat,
            target: projectChatTarget,
            retry: retrying,
          }),
        },
        (event) => {
          if (event.type === "intent" && event.agentLabel)
            setProjectChatPendingLabel(event.agentLabel);
          updateChatProcess(projectProcessRef, setProjectProcessSteps, event);
          if (event.type === "delta" && event.text)
            setProjectLiveReply((current) => current + event.text);
          if (event.type === "delta_reset") setProjectLiveReply("");
        },
      );
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: result.reply,
          processSteps: projectProcessRef.current,
          agentLabel: result.agentLabel,
        },
      ]);
      setProjectLiveReply("");
    } catch (e) {
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setProjectLiveReply("");
      setError(message);
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `这次没有完成：${message}`,
          processSteps: projectProcessRef.current,
          quickReplies: ["重试本轮"],
        },
      ]);
    } finally {
      setProjectChatBusy(false);
    }
  }

  async function regenerate() {
    if (!bundle || activeJobId) return;
    const hasExistingWork =
      bundle.episodes.some((episode) => episode.script.trim()) ||
      bundle.characters.length > 0 ||
      bundle.shots.length > 0;
    const hasUnsavedDraft = bundle.episodes.some(
      (episode) =>
        scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script,
    );
    if (
      (hasExistingWork || hasUnsavedDraft) &&
      !window.confirm(
        `重新生成会重建项目的剧本、人物与分镜，手动修改的剧本也可能被覆盖。${hasUnsavedDraft ? "当前还有未保存的剧本草稿，" : ""}请先导出或复制需要保留的内容。仍要继续吗？`,
      )
    )
      return;
    setBusy("generation");
    setError("");
    setNotice("");
    try {
      const result = await api<{ jobId: string }>(`/api/projects/${bundle.id}/generate`, {
        method: "POST",
      });
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice("已开始重新生成创作资产。");
      setScriptDrafts((current) => {
        const next = { ...current };
        bundle.episodes.forEach((episode) => delete next[episode.id]);
        return next;
      });
      await loadProject(bundle.id);
      await refreshProjects();
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法启动生成任务");
      setBusy("");
    }
  }

  async function resumeGeneration() {
    if (
      !bundle ||
      !latestJob ||
      latestJob.kind !== "creative" ||
      latestJob.status !== "failed" ||
      activeJobId ||
      !latestFailedResumeStage
    )
      return;
    setBusy("generation");
    setError("");
    setNotice("");
    try {
      const savedDraftIds: string[] = [];
      for (const episode of bundle.episodes) {
        const draft = scriptDrafts[episode.id];
        if (draft !== undefined && draft !== episode.script) {
          await api(`/api/episodes/${episode.id}`, {
            method: "PATCH",
            body: JSON.stringify({ script: draft }),
          });
          savedDraftIds.push(episode.id);
        }
      }
      const result = await api<{ jobId: string; resumedFrom: string }>(
        `/api/projects/${bundle.id}/generate`,
        {
          method: "POST",
          body: JSON.stringify({ resumeJobId: latestJob.id }),
        },
      );
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice(
        result.resumedFrom === "continuity_editor"
          ? "已从连续性审稿阶段继续；已保存的故事、剧本、人物与分镜都会保留。"
          : result.resumedFrom === "screenwriter"
            ? "已从剧本编写阶段继续；已完成分集会保留，只补写未完成剧本，再继续生成分镜与审稿。"
            : "已从分镜阶段继续；已保存的故事、剧本和人物会保留，只补齐未完成的分镜。",
      );
      if (savedDraftIds.length)
        setScriptDrafts((current) => {
          const next = { ...current };
          savedDraftIds.forEach((id) => delete next[id]);
          return next;
        });
      await loadProject(bundle.id);
      await refreshProjects();
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法继续创作任务");
      setBusy("");
    }
  }

  async function saveStoryBible(storyBible: StoryBible): Promise<boolean> {
    if (!bundle) return false;
    setBusy("story-bible");
    setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}`, {
        method: "PATCH",
        body: JSON.stringify({ storyBible }),
      });
      await loadProject(bundle.id);
      setNotice(result.message || "故事圣经已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "故事圣经保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function saveScript(
    episode: EpisodeRecord,
    script: string,
    metadata?: Partial<
      Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">
    >,
  ): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-${episode.id}`);
    setError("");
    try {
      await api(`/api/episodes/${episode.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...metadata, script }),
      });
      await loadProject(bundle.id);
      setScriptDrafts((current) => {
        const next = { ...current };
        delete next[episode.id];
        return next;
      });
      setNotice("剧本已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseScript(
    episode: EpisodeRecord,
    instruction: string,
    currentScript: string,
  ): Promise<{ script: string; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    const result = await api<{ script: string; notes: string }>(`/api/episodes/${episode.id}`, {
      method: "POST",
      body: JSON.stringify({ action: "revise", instruction, currentScript }),
    });
    return result;
  }

  async function saveCharacter(
    characterId: string,
    patch: Partial<CharacterRecord>,
  ): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-character-${characterId}`);
    setError("");
    try {
      const result = await api<{ message?: string }>(
        `/api/projects/${bundle.id}/characters/${characterId}`,
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      await loadProject(bundle.id);
      setNotice(result.message || "人物设定已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "人物保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseCharacter(
    characterId: string,
    instruction: string,
    currentCharacter: Partial<CharacterRecord>,
  ): Promise<{ character: Partial<CharacterRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ character: Partial<CharacterRecord>; notes: string }>(
      `/api/projects/${bundle.id}/characters/${characterId}`,
      { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentCharacter }) },
    );
  }

  async function saveShot(shotId: string, patch: Partial<ShotRecord>): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-shot-${shotId}`);
    setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}/shots/${shotId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await loadProject(bundle.id);
      setNotice(result.message || "分镜已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "分镜保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseShot(
    shotId: string,
    instruction: string,
    currentShot: Partial<ShotRecord>,
  ): Promise<{ shot: Partial<ShotRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ shot: Partial<ShotRecord>; notes: string }>(
      `/api/projects/${bundle.id}/shots/${shotId}`,
      { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentShot }) },
    );
  }

  async function loadRevisions(
    assetType: AssetRevisionType,
    assetId: string,
  ): Promise<AssetRevisionRecord[]> {
    if (!bundle) return [];
    const result = await api<{ revisions: AssetRevisionRecord[] }>(
      `/api/projects/${bundle.id}/revisions?type=${assetType}&assetId=${encodeURIComponent(assetId)}`,
    );
    return result.revisions;
  }

  async function restoreRevision(revisionId: string) {
    if (!bundle) return;
    const result = await api<{ assetType: AssetRevisionType; assetId: string; message: string }>(
      `/api/projects/${bundle.id}/revisions`,
      { method: "POST", body: JSON.stringify({ revisionId }) },
    );
    await loadProject(bundle.id);
    if (result.assetType === "episode") {
      const restoredEpisode = bundle.episodes.find((episode) => episode.id === result.assetId);
      if (restoredEpisode)
        setScriptDrafts((current) => {
          const next = { ...current };
          delete next[result.assetId];
          return next;
        });
    }
    setNotice(result.message);
  }

  async function moveProjectToTrash(projectId: string) {
    if (!window.confirm("将项目移入回收站？项目、剧本和已生成素材都会保留，可从回收站恢复。"))
      return;
    try {
      await api(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "trash" }),
      });
      if (window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) === projectId)
        window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
      setBundle(null);
      setShowNew(false);
      await Promise.all([refreshProjects("active"), refreshProjects("trash")]);
      setStudioModule("trash");
      setNotice("项目已移入回收站，可以在 7 天内恢复。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "移入回收站失败");
    }
  }

  async function restoreProject(projectId: string) {
    try {
      await api(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "restore" }),
      });
      await Promise.all([refreshProjects("trash"), refreshProjects("active")]);
      setNotice("项目已恢复到项目列表。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "恢复项目失败");
    }
  }

  async function openTrash() {
    window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    setStudioModule("trash");
    setShowNew(false);
    setBundle(null);
    setMobileNav(false);
    setError("");
    try {
      await refreshProjects("trash");
    } catch (e) {
      setError(e instanceof Error ? e.message : "回收站读取失败");
    }
  }

  async function permanentlyDeleteProject(projectId: string) {
    const target = trashedProjects.find((project) => project.id === projectId);
    if (
      !target ||
      !window.confirm(`永久删除“${target.title}”？项目、剧本和本地生成素材都将无法恢复。`)
    )
      return;
    try {
      await api(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "delete-permanent" }),
      });
      await refreshProjects("trash");
      setNotice("项目已永久删除。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "永久删除失败");
    }
  }

  async function generateImage(kind: "character" | "shot", id: string) {
    if (!bundle || activeJobId) return;
    setBusy(`${kind}-${id}`);
    setError("");
    let submitted = false;
    try {
      const route =
        kind === "character"
          ? `/api/projects/${bundle.id}/characters/${id}/image`
          : `/api/projects/${bundle.id}/shots/${id}/image`;
      const result = await api<{ jobId: string }>(route, { method: "POST" });
      submitted = true;
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      await loadProject(bundle.id);
      setNotice(
        kind === "character"
          ? "角色图任务已提交，可在运行记录查看实际模型和工具。"
          : "分镜关键帧任务已提交，可在运行记录查看实际模型和工具。",
      );
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "图片生成失败");
    } finally {
      if (!submitted) setBusy("");
    }
  }

  async function renderVideos(provider: "comfyui" | "video-model", shotIds?: string[]) {
    if (!bundle || activeJobId) return;
    setBusy("render");
    setError("");
    try {
      const result = await api<{ jobId: string; shotCount: number }>(
        `/api/projects/${bundle.id}/render`,
        { method: "POST", body: JSON.stringify({ provider, shotIds }) },
      );
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice(`已提交 ${result.shotCount} 个镜头的视频生成任务。`);
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法启动视频生成");
      setBusy("");
    }
  }

  async function exportProject() {
    if (!bundle) return;
    const unsavedEpisode = bundle.episodes.find(
      (episode) =>
        scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script,
    );
    if (unsavedEpisode) {
      setActiveEpisodeId(unsavedEpisode.id);
      setProjectContentTab("text");
      setTextWorkspaceSection("script");
      window.requestAnimationFrame(() =>
        scriptSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
      );
      setNotice(
        `EP ${String(unsavedEpisode.number).padStart(2, "0")} 有未保存修改。先保存剧本，再导出项目创作包。`,
      );
      return;
    }
    setBusy("export");
    try {
      const response = await fetch(`/api/projects/${bundle.id}/export`);
      if (!response.ok) throw new Error("导出失败");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${bundle.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "OrangeComedy"}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("项目创作包已导出为 JSON。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败");
    } finally {
      setBusy("");
    }
  }

  async function copyPrompt(prompt: string) {
    try {
      await navigator.clipboard.writeText(prompt);
      setError("");
      setNotice("视频提示词已复制到剪贴板。");
    } catch {
      setError("无法访问剪贴板，请检查浏览器权限后重试。");
    }
  }

  return (
    <main className={`studio-shell ${sidebarCollapsed ? "sidebar-is-collapsed" : ""}`}>
      {mobileNav && (
        <Button
          className="sidebar-scrim"
          onClick={() => setMobileNav(false)}
          aria-label="关闭导航菜单"
        />
      )}
      <aside
        id="studio-navigation"
        className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}
        aria-label="主导航"
      >
        <div className="brand-row">
          <div className="brand-mark">
            <span className="brand-sun" />
            <span className="brand-line" />
          </div>
          <div>
            <div className="brand-name">
              orange<span>comedy</span>
            </div>
            <div className="brand-caption">AI DRAMA STUDIO</div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="sidebar-collapse-toggle"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            aria-label={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
            aria-controls="studio-navigation"
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
          >
            {sidebarCollapsed ? <PanelLeft size={18} /> : <PanelRight size={18} />}
          </Button>
        </div>
        <div className="side-section-label">工作台</div>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "projects" ? "side-link-active" : ""}`}
          title="项目工作台"
          onClick={() => {
            setStudioModule("projects");
            setMobileNav(false);
          }}
        >
          <ScanEye size={17} /> <span>项目工作台</span>
          <span className="side-count">{projects.length}</span>
        </Button>
        <div className="side-section-label side-section-spaced">创作工具</div>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "skills" ? "side-link-active" : ""}`}
          title="Skill 模块"
          onClick={() => {
            setStudioModule("skills");
            setMobileNav(false);
          }}
        >
          <Layers3 size={17} /> <span>Skill 模块</span>
          <span className="side-count">{creativeSkills.length}</span>
        </Button>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "models" && modelTab !== "logs" ? "side-link-active" : ""}`}
          title="模型与工具"
          onClick={() => openSettings("vendors")}
        >
          <Server size={17} /> <span>模型与工具</span>
          <span className="side-count">
            {providers.videoEngines.model || providers.text || providers.image ? "已连接" : "配置"}
          </span>
        </Button>
        <div className="side-section-label side-section-spaced">管理</div>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "models" && modelTab === "logs" ? "side-link-active" : ""}`}
          title="错误日志"
          onClick={() => {
            setModelTab("logs");
            setStudioModule("models");
            setMobileNav(false);
          }}
        >
          <ScrollText size={17} /> <span>错误日志</span>
        </Button>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "trash" ? "side-link-active" : ""}`}
          title="回收站"
          onClick={() => void openTrash()}
        >
          <Trash2 size={17} /> <span>回收站</span>
          {trashedProjects.length > 0 && (
            <span className="side-count">{trashedProjects.length}</span>
          )}
        </Button>
        <div className="side-section-title">
          <span>最近项目</span>
          <Button
            variant="ghost"
            size="icon"
            className="mini-icon"
            onClick={() => startNewProject()}
            aria-label="新建项目"
          >
            <Plus size={15} />
          </Button>
        </div>
        <div className="project-list">
          {projects.length === 0 && <div className="side-empty">你的故事从这里开始。</div>}
          {projects.map((project, index) => (
            <Button
              unstyled
              variant="default"
              size="default"
              key={project.id}
              className={`project-link ${bundle?.id === project.id ? "project-link-active" : ""}`}
              title={project.title}
              aria-label={project.title}
              onClick={() => selectProject(project)}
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
          ))}
        </div>
        <div className="sidebar-bottom">
          <Button
            className="provider-card provider-card-button"
            title="模型配置"
            aria-label="打开模型配置"
            onClick={() => openSettings("text")}
          >
            <div className="provider-card-head">
              <Settings2 size={15} />
              <span className={`provider-light ${providers.text ? "is-ready" : ""}`} />
              <span>模型配置</span>
            </div>
            <div className="provider-row">
              <span>文本创作</span>
              <b className={providers.text ? "online" : "offline"}>
                {providers.text ? "已配置" : "需配置"}
              </b>
            </div>
            <div className="provider-row">
              <span>图像生成</span>
              <b className={providers.image ? "online" : "offline"}>
                {providers.image ? "已配置" : "未配置"}
              </b>
            </div>
            <div className="provider-row">
              <span>视频渲染</span>
              <b className={providers.video ? "online" : "offline"}>
                {providers.videoEngines.comfyui && providers.videoEngines.model
                  ? "双引擎已配置"
                  : providers.videoEngines.comfyui
                    ? "ComfyUI 已配置"
                    : providers.videoEngines.model
                      ? "视频模型已配置"
                      : "未配置"}
              </b>
            </div>
            <div className="provider-row">
              <span>MP4 合成</span>
              <b className={providers.ffmpeg ? "online" : "offline"}>
                {providers.ffmpeg ? "FFmpeg 已配置" : "未配置"}
              </b>
            </div>
            <span className="provider-settings-hint">
              <Settings2 size={12} /> 管理模型与工具
            </span>
          </Button>
          <div className="profile-row">
            <div className="avatar-small">O</div>
            <div>
              <b>Orange Studio</b>
              <small>本地创作空间</small>
            </div>
            <MoreHorizontal size={18} className="muted-icon" />
          </div>
        </div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <Button
            variant="ghost"
            size="icon"
            className="icon-button mobile-menu"
            onClick={() => setMobileNav((open) => !open)}
            aria-label={mobileNav ? "关闭菜单" : "打开菜单"}
            aria-controls="studio-navigation"
            aria-expanded={mobileNav}
          >
            {mobileNav ? <X size={20} /> : <Menu size={20} />}
          </Button>
          <div className="breadcrumb">
            <span>OrangeComedy</span>
            <span className="crumb-slash">/</span>
            <b>
              {studioModule === "skills"
                ? "Skill 模块"
                : studioModule === "models"
                  ? "模型与服务"
                  : studioModule === "trash"
                    ? "回收站"
                    : showNew
                      ? "新建短剧"
                      : bundle?.title || "项目工作台"}
            </b>
          </div>
          <div className="topbar-right">
            <span className="local-pill">
              <span /> 本地工作区
            </span>
            <Button
              size="default"
              variant="outline"
              className="settings-trigger"
              onClick={() => openSettings("text")}
            >
              <Settings2 size={15} /> 模型与工具
            </Button>
          </div>
        </header>

        <div
          className={`content-scroll ${showNew && studioModule === "projects" ? "content-scroll-creation" : ""} ${bundle && studioModule === "projects" && !showNew ? "content-scroll-project" : ""} ${studioModule === "models" ? "content-scroll-models" : ""}`}
          ref={contentScrollRef}
        >
          {notice && (
            <div className="toast toast-success" role="status">
              <Check size={15} />
              {notice}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setNotice("")}
                aria-label="关闭提示"
              >
                <X size={14} />
              </Button>
            </div>
          )}
          {error && (
            <div className="toast toast-error" role="alert">
              <AlertCircle size={15} />
              {error}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setError("")}
                aria-label="关闭错误提示"
              >
                <X size={14} />
              </Button>
            </div>
          )}
          <div
            className={`module-view ${studioModule !== "projects" ? "module-view-hidden" : ""} ${showNew && studioModule === "projects" ? "module-view-new-project" : ""}`}
          >
            {loading ? (
              <LoadingState />
            ) : showNew ? (
              <NewProjectForm
                key={creationPreset || "blank"}
                processSteps={creationProcessSteps}
                pendingLabel={creationPendingLabel}
                onCancel={() => {
                  setShowNew(false);
                  setBundle(null);
                }}
                chat={creationChat}
                chatInput={creationChatInput}
                onChatInputChange={setCreationChatInput}
                onSendChat={sendCreationChat}
                chatBusy={creationChatBusy}
                liveReply={creationLiveReply}
              />
            ) : bundle ? (
              <>
                <section className="project-workspace-shell" key={bundle.id}>
                  <header className="project-overview-header">
                    <div className="project-content-title-row">
                      <div>
                        <div className="eyebrow">
                          <span className="eyebrow-mark" />
                          {bundle.generationMode === "ai" ? "AI 创作项目" : "Demo 项目"}
                        </div>
                        <h1>{bundle.title}</h1>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="default"
                            variant="outline"
                            className="project-actions-trigger"
                            aria-label="项目操作"
                          >
                            <MoreHorizontal size={17} />
                            <span>项目操作</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="project-actions-popover">
                          <DropdownMenuItem
                            onSelect={() => void exportProject()}
                            disabled={busy === "export"}
                          >
                            <ArrowDownToLine size={14} />
                            {busy === "export" ? "导出中…" : "导出项目"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={regenerate}
                            disabled={busy === "generation" || Boolean(activeJobId)}
                          >
                            <RefreshCw size={14} className={busy === "generation" ? "spin" : ""} />
                            {busy === "generation" || (activeJobId && busy === "task")
                              ? "创作中…"
                              : "重新生成项目"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="is-destructive"
                            onSelect={() => void moveProjectToTrash(bundle.id)}
                            disabled={Boolean(activeJobId)}
                            title={activeJobId ? "任务运行中，完成后可移入回收站" : undefined}
                          >
                            <Trash2 size={14} />
                            移入回收站
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <div className="project-meta-row">
                      <span>
                        <Clock3 size={14} />
                        更新于 {formatDate(bundle.updatedAt)}
                      </span>
                      <span>
                        <Film size={14} />
                        {bundle.episodeCount} 集 · 每集约 {formatDuration(bundle.targetDuration)}
                      </span>
                      <span>
                        <span className="meta-dot" />
                        {bundle.aspectRatio} {bundle.aspectRatio === "9:16" ? "竖屏" : "横屏"}
                      </span>
                      <span className={`status-chip status-${bundle.status}`}>
                        {bundle.status === "generating"
                          ? "创作进行中"
                          : bundle.status === "failed"
                            ? "上次生成失败"
                            : bundle.status === "draft"
                              ? "等待开始"
                              : "创作资产已就绪"}
                      </span>
                    </div>
                    {latestJob?.status === "failed" && (
                      <section className="project-failure-notice" role="alert">
                        <div className="project-failure-copy">
                          <b>
                            <AlertCircle size={15} />
                            创作任务在「{jobLabel(latestJob)}」阶段中断
                          </b>
                          <p>
                            {latestJob.error ||
                              "查看执行记录了解中断位置和详细错误。已有内容仍保留，可以继续编辑。"}
                          </p>
                        </div>
                        <div>
                          <Button variant="ghost" size="sm" onClick={openExecutionDetails}>
                            <Workflow size={13} />
                            查看记录
                          </Button>
                          <Button
                            variant="default"
                            size="sm"
                            onClick={latestFailedResumeStage ? resumeGeneration : regenerate}
                            disabled={Boolean(activeJobId) || busy === "generation"}
                          >
                            <RefreshCw size={13} />
                            {latestFailedResumeStage ? "继续生成" : "重新生成"}
                          </Button>
                        </div>
                      </section>
                    )}
                    {(activeJobId ||
                      latestJob?.status === "running" ||
                      latestJob?.status === "queued") && (
                      <JobProgress
                        job={bundle.jobs.find((job) => job.id === activeJobId) || latestJob}
                      />
                    )}
                  </header>
                  <div className="project-dual-workspace">
                    <section className="project-content-module" aria-label="项目创作内容">
                      <Tabs
                        value={projectContentTab}
                        onValueChange={selectProjectContentTab}
                        className="project-tabs-root"
                      >
                        <div className="project-module-toolbar">
                          <TabsList className="project-content-tabs" aria-label="创作模块">
                            <TabsTrigger value="text" id="project-module-tab-text">
                              <span>
                                <ScrollText size={15} />
                                文本创作
                              </span>
                              <small>
                                文本模型 {providers.text ? "已连接" : "未配置"}
                                <i>故事 · 人物 · 剧本</i>
                              </small>
                            </TabsTrigger>
                            <TabsTrigger value="image" id="project-module-tab-image">
                              <span>
                                <ImagePlus size={15} />
                                图片生成
                              </span>
                              <small>
                                图片模型 {providers.image ? "已连接" : "未配置"}
                                <i>三视图 · 关键帧</i>
                              </small>
                            </TabsTrigger>
                            <TabsTrigger value="video" id="project-module-tab-video">
                              <span>
                                <Film size={15} />
                                视频生成
                              </span>
                              <small>
                                {providers.video ? "视频服务已连接" : "视频服务未配置"}
                                <i>
                                  {bundle.shots.filter((shot) => shot.videoPath).length} /{" "}
                                  {bundle.shots.length} 段已生成
                                  {providers.videoEngines.model || providers.videoEngines.comfyui
                                    ? ` · ${[providers.videoEngines.model ? "视频模型" : "", providers.videoEngines.comfyui ? "ComfyUI" : ""].filter(Boolean).join(" / ")}`
                                    : ""}
                                </i>
                              </small>
                            </TabsTrigger>
                          </TabsList>
                          <Button
                            size="default"
                            variant="outline"
                            type="button"
                            className="project-ai-toggle"
                            onClick={() => setProjectChatOpen(true)}
                            aria-haspopup="dialog"
                            aria-label="打开 AI 创作助手"
                          >
                            <MessageCircle size={15} />
                            <span>AI 助手</span>
                            {projectChat.length > 0 && <small>{projectChat.length}</small>}
                          </Button>
                        </div>
                        <div className="project-content-scroll" ref={projectContentScrollRef}>
                          <TabsContent
                            forceMount
                            value="text"
                            className="project-content-panel project-content-section"
                            id="project-module-panel-text"
                          >
                            <div className="text-workspace" ref={textWorkspaceDetailRef}>
                              <Tabs
                                value={textWorkspaceSection}
                                onValueChange={(value) =>
                                  openTextSection(value as TextWorkspaceSection)
                                }
                                className="text-workspace-tabs"
                              >
                                <TabsList className="text-workspace-nav" aria-label="文本创作内容">
                                  {textSectionItems.map((item) => {
                                    const Icon = item.icon;
                                    return (
                                      <TabsTrigger
                                        value={item.id}
                                        id={`text-section-tab-${item.id}`}
                                        key={item.id}
                                        className={
                                          textWorkspaceSection === item.id ? "is-active" : ""
                                        }
                                      >
                                        <Icon size={15} />
                                        <span>{item.title}</span>
                                        <small>{item.meta}</small>
                                      </TabsTrigger>
                                    );
                                  })}
                                </TabsList>
                                <div className="text-workspace-stage">
                                  <TabsContent
                                    forceMount
                                    value="story"
                                    className="text-workspace-pane"
                                    id="text-section-panel-story"
                                  >
                                    <TextOverview
                                      bundle={bundle}
                                      onSelectEpisode={openScriptForEpisode}
                                      onSaveStoryBible={saveStoryBible}
                                      onStartAIEdit={openAIEdit}
                                    />
                                  </TabsContent>
                                  <TabsContent
                                    forceMount
                                    value="characters"
                                    className="text-workspace-pane"
                                    id="text-section-panel-characters"
                                  >
                                    <CharactersWorkspace
                                      bundle={bundle}
                                      onSave={saveCharacter}
                                      onRevise={reviseCharacter}
                                      onLoadRevisions={(id) => loadRevisions("character", id)}
                                      onRestoreRevision={restoreRevision}
                                      busy={busy}
                                      onStartAIEdit={openAIEdit}
                                    />
                                  </TabsContent>
                                  <TabsContent
                                    forceMount
                                    value="hooks"
                                    className="text-workspace-pane"
                                    id="text-section-panel-hooks"
                                  >
                                    <HooksWorkspace
                                      bundle={bundle}
                                      onSelectEpisode={openScriptForEpisode}
                                      onStartAIEdit={openAIEdit}
                                    />
                                  </TabsContent>
                                  <TabsContent
                                    forceMount
                                    value="script"
                                    className="text-workspace-pane"
                                    id="text-section-panel-script"
                                    ref={scriptSectionRef}
                                  >
                                    <ScriptWorkspace
                                      key={activeEpisode?.id ?? "no-episode"}
                                      bundle={bundle}
                                      activeEpisode={activeEpisode}
                                      activeEpisodeId={activeEpisode?.id ?? ""}
                                      setActiveEpisode={setActiveEpisodeId}
                                      draft={
                                        activeEpisode
                                          ? (scriptDrafts[activeEpisode.id] ?? activeEpisode.script)
                                          : ""
                                      }
                                      onDraftChange={(value) => {
                                        if (activeEpisode)
                                          setScriptDrafts((current) => ({
                                            ...current,
                                            [activeEpisode.id]: value,
                                          }));
                                      }}
                                      onSave={saveScript}
                                      onRevise={reviseScript}
                                      onLoadRevisions={(id) => loadRevisions("episode", id)}
                                      onRestoreRevision={restoreRevision}
                                      busy={busy}
                                      onStartAIEdit={openAIEdit}
                                    />
                                  </TabsContent>
                                </div>
                              </Tabs>
                            </div>
                          </TabsContent>
                          <TabsContent
                            forceMount
                            value="image"
                            className="project-content-panel project-content-section"
                            id="project-module-panel-image"
                          >
                            <Collapsible className="project-content-subsection">
                              <CollapsibleTrigger
                                onClick={() => setProjectChatTarget("图片生成 · 人物三视图")}
                              >
                                <span>
                                  <UserRound size={14} />
                                  人物三视图
                                </span>
                                <small>
                                  {
                                    bundle.characters.filter((character) => character.imagePath)
                                      .length
                                  }{" "}
                                  / {bundle.characters.length} 位已生成
                                </small>
                                <ChevronRight size={13} />
                              </CollapsibleTrigger>
                              <CharacterImageWorkspace
                                characters={bundle.characters}
                                onGenerate={generateImage}
                                onSave={saveCharacter}
                                onLoadRevisions={(id) => loadRevisions("character", id)}
                                onRestoreRevision={restoreRevision}
                                busy={busy}
                                taskActive={Boolean(activeJobId)}
                                imageConnected={providers.image}
                                onConfigure={() => openSettings("image")}
                                onStartAIEdit={openAIEdit}
                              />
                            </Collapsible>
                            <Collapsible className="project-content-subsection">
                              <CollapsibleTrigger
                                onClick={() => setProjectChatTarget("图片生成 · 分镜关键帧")}
                              >
                                <span>
                                  <Clapperboard size={14} />
                                  分镜关键帧
                                </span>
                                <small>
                                  {bundle.shots.filter((shot) => shot.imagePath).length} /{" "}
                                  {bundle.shots.length} 张已生成
                                </small>
                                <ChevronRight size={13} />
                              </CollapsibleTrigger>
                              <StoryboardWorkspace
                                bundle={bundle}
                                onGenerateImage={generateImage}
                                onSave={saveShot}
                                onRevise={reviseShot}
                                onLoadRevisions={(id) => loadRevisions("shot", id)}
                                onRestoreRevision={restoreRevision}
                                busy={busy}
                                taskActive={Boolean(activeJobId)}
                                imageConnected={providers.image}
                                onConfigure={() => openSettings("image")}
                                onStartAIEdit={openAIEdit}
                              />
                            </Collapsible>
                          </TabsContent>
                          <TabsContent
                            forceMount
                            value="video"
                            className="project-content-panel project-content-section"
                            id="project-module-panel-video"
                          >
                            <PreviewWorkspace
                              bundle={bundle}
                              onRender={renderVideos}
                              onCopyPrompt={copyPrompt}
                              onSaveShot={saveShot}
                              busy={busy}
                              taskActive={Boolean(activeJobId)}
                              videoConnected={providers.video}
                              videoEngines={providers.videoEngines}
                              ffmpegConnected={providers.ffmpeg}
                              onConfigure={() => openSettings("video")}
                              onStartAIEdit={openAIEdit}
                            />
                          </TabsContent>
                          <Collapsible
                            className="project-content-section project-activity-section"
                            open={traceSectionOpen}
                            onOpenChange={setTraceSectionOpen}
                            ref={traceSectionRef}
                          >
                            <CollapsibleTrigger onClick={() => setProjectChatTarget("AI 执行记录")}>
                              <span>
                                <Workflow size={15} />
                                AI 执行记录
                              </span>
                              <small>{bundle.jobs.length} 条任务记录 · Skills 与工具调用</small>
                              <ChevronRight size={14} />
                            </CollapsibleTrigger>
                            <WorkflowWorkspace bundle={bundle} skills={skills} />
                          </Collapsible>
                        </div>
                      </Tabs>
                    </section>
                    {projectChatOpen && (
                      <Dialog open={projectChatOpen} onOpenChange={setProjectChatOpen}>
                        <DialogContent
                          overlayClassName="project-ai-overlay"
                          className="project-ai-drawer"
                          aria-labelledby="project-ai-title"
                          showClose={false}
                        >
                          <CreativeChatPanel
                            bundle={bundle}
                            chat={
                              aiEditTarget
                                ? projectChat.filter(
                                    (message) =>
                                      message.target ===
                                      `${aiEditTarget.kind}:${aiEditTarget.assetId}:${aiEditField}`,
                                  )
                                : projectChat
                            }
                            processSteps={projectProcessSteps}
                            liveReply={projectLiveReply}
                            pendingLabel={projectChatPendingLabel}
                            chatInput={projectChatInput}
                            onChatInputChange={setProjectChatInput}
                            onSendChat={sendProjectChat}
                            chatBusy={projectChatBusy}
                            target={projectChatTarget}
                            onClose={() => setProjectChatOpen(false)}
                            aiEditTarget={aiEditTarget}
                            aiEditField={aiEditField}
                            onAIEditFieldChange={selectAIEditField}
                            aiEditCandidate={aiEditCandidate}
                            onAIEditCandidateChange={(value) =>
                              setAIEditCandidate((current) =>
                                current ? { ...current, value } : current,
                              )
                            }
                            onApplyAIEdit={() => void applyAIEditCandidate()}
                            onExitAIEdit={() => {
                              setAIEditTarget(null);
                              setAIEditCandidate(null);
                              setProjectProcessSteps([]);
                            }}
                          />
                        </DialogContent>
                      </Dialog>
                    )}
                  </div>
                </section>
              </>
            ) : projects.length || trashedProjects.length ? (
              <ProjectHome
                projects={visibleProjects}
                allProjects={projects}
                query={projectQuery}
                filter={homeFilter}
                trash={false}
                onQueryChange={setProjectQuery}
                onFilterChange={setHomeFilter}
                onNew={startNewProject}
                onSelect={selectProject}
                onTrash={moveProjectToTrash}
                onRestore={restoreProject}
              />
            ) : (
              <Welcome
                providers={providers}
                onNew={startNewProject}
                onConfigure={() => openSettings("text")}
              />
            )}
          </div>
          <div className={`module-view ${studioModule !== "skills" ? "module-view-hidden" : ""}`}>
            <SkillsWorkspace
              skills={skills}
              onSkillsChange={setSkills}
              onNotice={setNotice}
              onError={setError}
            />
          </div>
          <div className={`module-view ${studioModule !== "trash" ? "module-view-hidden" : ""}`}>
            <TrashWorkspace
              projects={trashedProjects}
              onRestore={restoreProject}
              onDelete={permanentlyDeleteProject}
              onBack={() => {
                setStudioModule("projects");
              }}
            />
          </div>
          <div className={`module-view ${studioModule !== "models" ? "module-view-hidden" : ""}`}>
            <ModelSettingsPage
              key={modelTab}
              initialTab={modelTab}
              initialRole="text"
              embedded
              onBack={() => {
                setStudioModule("projects");
              }}
            />
          </div>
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

function LoadingState() {
  return (
    <div className="center-state">
      <LoaderCircle className="spin" size={28} />
      <span>正在打开创作空间…</span>
    </div>
  );
}

function JobProgress({ job }: { job?: JobRecord }) {
  if (!job) return null;
  const headline =
    job.status === "queued"
      ? "任务已排队"
      : job.kind === "creative"
        ? "正在生成创作资产"
        : job.kind === "video_render"
          ? "正在渲染视频"
          : "正在生成图像";
  return (
    <div className="job-banner" role="status">
      <div className="job-orb">
        <LoaderCircle size={17} className="spin" />
      </div>
      <div className="job-copy">
        <div>
          <b>{headline}</b>
          <span>
            {jobLabel(job)} · {job.events.at(-1)?.message || "正在准备"}
          </span>
        </div>
        <div className="progress-track">
          <i style={{ width: `${Math.max(job.progress, 4)}%` }} />
        </div>
      </div>
      <strong>{job.progress}%</strong>
    </div>
  );
}
