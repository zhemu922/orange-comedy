"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import {
  AlertCircle, ArchiveRestore, ArrowDownToLine, ArrowLeft, ArrowRight, BadgeCheck, BookOpen,
  Check, CheckCircle2, Clapperboard, Clock3, Copy, Download, Film, FolderOpen,
  ImagePlus, LoaderCircle, Menu, MoreHorizontal, Palette, Pencil, Play,
  Plus, RefreshCw, Save, ScanEye, ScrollText, Search, Sparkles, WandSparkles,
  X, Settings2, Workflow, Bot, Wrench, ShieldCheck, Server, MessageCircle, Send, UserRound,
  Layers3, PenLine, Trash2, FilePlus2, ChevronRight, CircleCheck, History as HistoryIcon,
} from "lucide-react";
import type { AssetRevisionRecord, AssetRevisionType, CharacterRecord, EpisodeRecord, JobRecord, ProjectBundle, ProjectChatRecord, ProjectRecord, ProjectStatus, ShotRecord, StoryBible } from "@/lib/types";
import { creativeSkills, upstreamSkillReuse } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";
import ModelSettingsPage from "@/components/model-settings-page";

type SelectOption = { value: string; label: string };

function SelectField({ label, value, options, onChange, searchable = false }: { label: string; value: string; options: SelectOption[]; onChange: (value: string) => void; searchable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.value === value);
  const filtered = searchable && query.trim() ? options.filter((option) => option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : options;
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return <div className="ui-select-field" ref={ref}>
    <span className="ui-select-label">{label}</span>
    <button type="button" className={`ui-select-trigger ${open ? "is-open" : ""}`} onClick={() => setOpen((current) => !current)} aria-expanded={open}>
      <span>{selected?.label || "请选择"}</span><ChevronRight size={14} className="ui-select-chevron" />
    </button>
    {open && <div className="ui-select-popover" role="listbox">
      {searchable && <div className="ui-select-search"><Search size={13} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索选项" /></div>}
      <div className="ui-select-options">{filtered.map((option) => <button type="button" role="option" aria-selected={option.value === value} className={option.value === value ? "ui-select-option selected" : "ui-select-option"} key={option.value} onClick={() => { onChange(option.value); setOpen(false); setQuery(""); }}>{option.label}{option.value === value && <Check size={14} />}</button>)}{!filtered.length && <span className="ui-select-empty">没有匹配选项</span>}</div>
    </div>}
  </div>;
}

type HomeFilter = "all" | ProjectStatus;
type StudioModule = "projects" | "skills" | "models" | "trash";
type CreationPresetId = "premium-comic" | "live-action" | "narration" | "global-adaptation";
type SettingsTab = "text" | "image" | "video" | "vendors" | "catalog" | "assignments" | "comfyui" | "logs";
type VideoEngines = { comfyui: boolean; model: boolean };
type Providers = { text: boolean; image: boolean; video: boolean; ffmpeg: boolean; videoEngines: VideoEngines };
type ChatMessage = { role: "user" | "assistant"; text: string; processSteps?: ChatProcessStep[]; plan?: CreationPlan; quickReplies?: string[] };
type ChatProcessStep = { id: string; title: string; detail: string; status: "running" | "completed" | "failed"; toolName?: string };
type CreativeChatStreamEvent = { type: string; id?: string; title?: string; detail?: string; status?: ChatProcessStep["status"]; toolName?: string; error?: string; result?: unknown; text?: string; name?: string; action?: string };
type CreationPlan = { title: string; direction: string; genre: string; tone: string; visualStyle: string; episodeCount: number; targetDuration: number; aspectRatio: string };
const ACTIVE_PROJECT_STORAGE_KEY = "orange-comedy:active-project";

function restoreChatMessages(messages: ProjectChatRecord[]): ChatMessage[] {
  return messages.map((message) => {
    const metadata = message.metadata ?? {};
    return {
      role: message.role,
      text: message.text,
      ...(Array.isArray(metadata.processSteps) ? { processSteps: metadata.processSteps as ChatProcessStep[] } : {}),
      ...(metadata.plan && typeof metadata.plan === "object" ? { plan: metadata.plan as CreationPlan } : {}),
      ...(Array.isArray(metadata.quickReplies) ? { quickReplies: metadata.quickReplies as string[] } : {}),
    };
  });
}

const initialProviders: Providers = { text: false, image: false, video: false, ffmpeg: false, videoEngines: { comfyui: false, model: false } };
const creationPresets: Array<{ id: CreationPresetId; label: string; detail: string; genre: string; tone: string; visualStyle: string; direction: string; icon: typeof Film }> = [
  { id: "premium-comic", label: "精品漫剧", detail: "强冲突 · 连续悬念", genre: "古装传奇", tone: "强冲突 · 高反转 · 电影节奏", visualStyle: "电影感国风漫画，统一角色造型，竖屏构图", direction: "一个被抄家灭门的年轻医女，发现自己能看见每个人身上的死亡倒计时。她必须在七天内找出真正的幕后主使。", icon: Clapperboard },
  { id: "live-action", label: "真人短剧", detail: "人物关系 · 情绪推进", genre: "家庭情感", tone: "情绪浓度高 · 快节奏 · 强代入", visualStyle: "电影感真人短剧，真实光影，细腻表演，竖屏构图", direction: "一位回乡接手老照相馆的女儿，在一卷未冲洗的胶片里发现母亲隐藏了三十年的秘密。", icon: Film },
  { id: "narration", label: "漫剧解说", detail: "观点清楚 · 易于拆集", genre: "科幻冒险", tone: "节奏明快 · 信息清晰 · 每集有记忆点", visualStyle: "高完成度动态漫画，清晰构图，字幕留白，竖屏构图", direction: "用轻松易懂的方式讲述一座未来城市里，每个人都必须每周交换一次身份的奇妙规则。", icon: BookOpen },
  { id: "global-adaptation", label: "转绘出海", detail: "视觉鲜明 · 跨文化表达", genre: "都市奇幻", tone: "视觉先行 · 国际化表达 · 强情节", visualStyle: "国际流媒体质感的彩色漫画，鲜明轮廓，竖屏构图", direction: "一名夜班便利店店员发现，午夜后进店的顾客都来自尚未发生的平行人生。", icon: Sparkles },
];

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const result = await response.json().catch(() => ({})) as T & { error?: string; code?: string; kind?: string };
  if (!response.ok) {
    const error = new Error(result.error || `请求失败 (${response.status})`) as Error & { code?: string; kind?: string };
    error.code = typeof result.code === "string" ? result.code : undefined;
    error.kind = typeof result.kind === "string" ? result.kind : undefined;
    throw error;
  }
  return result;
}

async function streamApi<T>(url: string, init: RequestInit, onEvent: (event: CreativeChatStreamEvent) => void): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...init.headers } });
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string; code?: string; kind?: string };
    const error = new Error(result.error || `请求失败 (${response.status})`) as Error & { code?: string; kind?: string };
    error.code = result.code; error.kind = result.kind;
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
    if (type === "error") throw new Error(typeof payload.error === "string" ? payload.error : "AI 对话失败。");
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

function mergeChatProcess(current: ChatProcessStep[], event: CreativeChatStreamEvent): ChatProcessStep[] {
  if (event.type === "tool" && event.id && event.name) {
    const labels: Record<string, string> = { web_search: "联网搜索", fetch_webpage: "读取网页", create_project: "创建项目并启动创作" };
    const status = event.action === "completed" ? "completed" : event.action === "failed" ? "failed" : "running";
    const next: ChatProcessStep = { id: event.id, title: labels[event.name] ?? event.name, detail: event.detail ?? "正在执行工具。", status, toolName: event.name };
    const index = current.findIndex((step) => step.id === next.id);
    return index < 0 ? [...current, next] : current.map((step, itemIndex) => itemIndex === index ? next : step);
  }
  if (event.type !== "step" || !event.id || !event.title) return current;
  const next: ChatProcessStep = { id: event.id, title: event.title, detail: event.detail ?? "", status: event.status ?? "running", toolName: event.toolName };
  const index = current.findIndex((step) => step.id === next.id);
  if (index < 0) return [...current, next];
  return current.map((step, itemIndex) => itemIndex === index ? next : step);
}

function updateChatProcess(ref: { current: ChatProcessStep[] }, setSteps: (steps: ChatProcessStep[]) => void, event: CreativeChatStreamEvent) {
  const next = mergeChatProcess(ref.current, event);
  ref.current = next;
  setSteps(next);
}

function mediaUrl(path: string | null) {
  return path ? `/api/media/${path.split("/").map(encodeURIComponent).join("/")}` : "";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  if (total >= 60 && total % 60 === 0) return `${total / 60} 分钟`;
  if (total >= 60) return `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
  return `${total} 秒`;
}

function jobLabel(job?: JobRecord) {
  if (!job) return "等待创作";
  const labels: Record<string, string> = {
    story_architect: "故事架构", screenwriter: "剧本编写", character_designer: "角色设计",
    storyboard_director: "分镜设计", continuity_editor: "连续性审稿", rendering: "视频生成",
    character_image: "角色图生成", shot_image: "分镜图生成",
    completed: "已完成", failed: "生成失败", queued: "排队中",
  };
  return labels[job.stage] ?? job.stage;
}

export default function Studio() {
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [trashedProjects, setTrashedProjects] = useState<ProjectRecord[]>([]);
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [skills, setSkills] = useState<SkillDefinition[]>([]);
  const [providers, setProviders] = useState(initialProviders);
  const [studioModule, setStudioModule] = useState<StudioModule>("projects");
  const [modelTab, setModelTab] = useState<SettingsTab>("vendors");
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const scriptSectionRef = useRef<HTMLDetailsElement>(null);
  const traceSectionRef = useRef<HTMLDetailsElement>(null);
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
  const [projectQuery, setProjectQuery] = useState("");
  const [homeFilter, setHomeFilter] = useState<HomeFilter>("all");
  const [creationChat, setCreationChat] = useState<ChatMessage[]>([]);
  const [creationProcessSteps, setCreationProcessSteps] = useState<ChatProcessStep[]>([]);
  const creationProcessRef = useRef<ChatProcessStep[]>([]);
  const [creationPlan, setCreationPlan] = useState<CreationPlan | null>(null);
  const [creationChatInput, setCreationChatInput] = useState("");
  const [creationChatBusy, setCreationChatBusy] = useState(false);
  const [creationLiveReply, setCreationLiveReply] = useState("");
  const [projectChat, setProjectChat] = useState<ChatMessage[]>([]);
  const [projectProcessSteps, setProjectProcessSteps] = useState<ChatProcessStep[]>([]);
  const projectProcessRef = useRef<ChatProcessStep[]>([]);
  const [projectChatInput, setProjectChatInput] = useState("");
  const [projectChatBusy, setProjectChatBusy] = useState(false);
  const [projectLiveReply, setProjectLiveReply] = useState("");

  const refreshProjects = useCallback(async (view: "active" | "trash" = "active") => {
    const result = await api<{ projects: ProjectRecord[] }>(`/api/projects${view === "trash" ? "?view=trash" : ""}`);
    if (view === "trash") setTrashedProjects(result.projects);
    else setProjects(result.projects);
    return result.projects;
  }, []);

  const loadProject = useCallback(async (id: string) => {
    const next = await api<ProjectBundle>(`/api/projects/${id}`);
    setBundle(next);
    setActiveEpisodeId((current) => next.episodes.some((item) => item.id === current) ? current : next.episodes[0]?.id ?? "");
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ projects: ProjectRecord[] }>("/api/projects"),
      api<{ projects: ProjectRecord[] }>("/api/projects?view=trash"),
      api<{ providers: Providers }>("/api/health"),
      api<{ skills: SkillDefinition[] }>("/api/skills"),
    ]).then(([projectResult, trashResult, health, skillResult]) => {
      if (cancelled) return;
      setProjects(projectResult.projects);
      setTrashedProjects(trashResult.projects);
      setProviders(health.providers);
      setSkills(skillResult.skills);
      const savedProjectId = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
      if (savedProjectId && projectResult.projects.some((project) => project.id === savedProjectId)) {
        void loadProject(savedProjectId).then((next) => {
          if (cancelled) return;
          setProjectChat(restoreChatMessages(next.chatMessages ?? []));
          resumeProjectJob(next);
        }).catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "项目恢复失败"); }).finally(() => { if (!cancelled) setLoading(false); });
      } else {
        if (savedProjectId) window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
        setLoading(false);
      }
    }).catch((e) => { if (!cancelled) { setError(e.message); setLoading(false); } });
    return () => { cancelled = true; };
  }, [loadProject]);

  useEffect(() => {
    if (!activeJobId || !activeJobProjectId) return;
    const jobProjectId = activeJobProjectId;
    const timer = window.setInterval(async () => {
      try {
        const job = await api<JobRecord>(`/api/jobs/${activeJobId}`);
        if (job.status === "completed" || job.status === "failed") {
          window.clearInterval(timer);
          if (bundle?.id === jobProjectId) await loadProject(jobProjectId);
          await refreshProjects();
          setActiveJobId((current) => current === job.id ? "" : current);
          setActiveJobProjectId((current) => current === jobProjectId ? "" : current);
          setBusy("");
          if (bundle?.id === jobProjectId) {
            if (job.status === "failed") setError(job.error || "任务失败");
            else setNotice("任务已完成，内容已保存到项目。");
          }
        } else if (bundle?.id === jobProjectId) {
          await loadProject(jobProjectId);
        }
      } catch (e) { setError(e instanceof Error ? e.message : "进度读取失败"); }
    }, 1700);
    return () => window.clearInterval(timer);
  }, [activeJobId, activeJobProjectId, bundle, loadProject, refreshProjects]);

  const latestJob = bundle?.jobs[0];
  const activeEpisode = useMemo(() => bundle?.episodes.find((item) => item.id === activeEpisodeId) ?? bundle?.episodes[0] ?? null, [bundle, activeEpisodeId]);
  const visibleProjects = useMemo(() => projects.filter((project) => {
    const matchesQuery = `${project.title} ${project.direction} ${project.genre}`.toLocaleLowerCase().includes(projectQuery.trim().toLocaleLowerCase());
    return matchesQuery && (homeFilter === "all" || project.status === homeFilter);
  }), [projects, projectQuery, homeFilter]);

  function openScriptForEpisode(episodeId: string) {
    setActiveEpisodeId(episodeId);
    if (scriptSectionRef.current) {
      scriptSectionRef.current.open = true;
      scriptSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function openExecutionDetails() {
    if (traceSectionRef.current) {
      traceSectionRef.current.open = true;
      traceSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function openSettings(nextTab: SettingsTab = "text") {
    const modelKind = nextTab === "text" || nextTab === "image" || nextTab === "video";
    const connected = nextTab === "text" ? providers.text : nextTab === "image" ? providers.image : nextTab === "video" ? providers.video : true;
    const destination = modelKind && !connected ? "vendors" : nextTab;
    const nextModelTab: SettingsTab = destination === "text" || destination === "image" || destination === "video" ? "assignments" : destination;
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
    setBusy(!runningJob ? "" : runningJob.kind === "creative" ? "generation" : runningJob.kind === "video_render" ? "render" : "task");
  }

  function selectProject(project: ProjectRecord) {
    setStudioModule("projects");
    setShowNew(false);
    setNotice("");
    setError("");
    setProjectChat([]);
    setProjectProcessSteps([]);
    projectProcessRef.current = [];
    setProjectChatInput("");
    setProjectLiveReply("");
    window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, project.id);
    void loadProject(project.id).then((next) => { setProjectChat(restoreChatMessages(next.chatMessages ?? [])); resumeProjectJob(next); }).catch((e) => setError(e.message));
    setMobileNav(false);
  }

  function startNewProject(preset?: CreationPresetId) {
    window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    setStudioModule("projects");
    setBundle(null);
    setCreationPreset(preset ?? "");
    setShowNew(true);
    setCreationPlan(null);
    setCreationLiveReply("");
    const selectedPreset = creationPresets.find((item) => item.id === preset);
    setCreationChat([{ role: "assistant", text: selectedPreset
      ? `我已经载入「${selectedPreset.label}」的创作方向。先不用填写表单，我会一步一步和你确认：主角、核心冲突、世界规则、节奏和集数。你可以直接修改或回答我的问题。\n\n当前灵感是：${selectedPreset.direction}\n\n你想保留这个方向，还是先调整主角和冲突？`
      : "我们先只聊故事，不需要填写复杂表单。你想创作一部什么样的剧？可以从题材、主角、冲突或一个画面开始。",
      quickReplies: selectedPreset ? ["保留这个方向", "先调整主角", "先调整核心冲突"] : ["青春爱情动漫", "悬疑反转短剧", "我有一个故事灵感"] }]);
    setCreationProcessSteps([]);
    creationProcessRef.current = [];
    setCreationChatInput("");
    setMobileNav(false);
  }

  async function openCreatedProject(projectId: string, jobId: string) {
    setStudioModule("projects"); setShowNew(false); setBundle(null);
    setProjectChat([]); setProjectChatInput(""); setProjectProcessSteps([]); projectProcessRef.current = []; setProjectLiveReply("");
    setActiveJobId(jobId); setActiveJobProjectId(projectId); setBusy("generation"); setError("");
    window.localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, projectId);
    await refreshProjects();
    const next = await loadProject(projectId);
    setProjectChat(restoreChatMessages(next.chatMessages));
    setNotice("项目已创建，剧本、人物与分镜生成任务已启动。运行步骤会保留在这条对话下方。");
  }

  async function sendCreationChat(message?: string) {
    const text = (message ?? creationChatInput).trim();
    if (!text || creationChatBusy) return;
    setCreationChat((current) => [...current, { role: "user", text }]);
    setCreationChatInput(""); setCreationChatBusy(true); creationProcessRef.current = []; setCreationProcessSteps([]); setCreationLiveReply(""); setError("");
    try {
      const result = await streamApi<{ reply: string; draft: CreationPlan; readyToCreate: boolean; awaitingConfirmation?: boolean; projectCreated?: { projectId: string; jobId: string; title: string } | null }>("/api/creative-chat", { method: "POST", body: JSON.stringify({ message: text, history: creationChat, currentDraft: creationPlan }) }, (event) => {
        updateChatProcess(creationProcessRef, setCreationProcessSteps, event);
        if (event.type === "delta" && event.text) setCreationLiveReply((current) => current + event.text);
        if (event.type === "delta_reset") setCreationLiveReply("");
      });
      const previousMessages = result.projectCreated ? creationChat.map((item) => ({ ...item, quickReplies: undefined })) : creationChat;
      const hasStoryDraft = result.draft.direction.trim().length >= 24 && Boolean(result.draft.title || result.draft.genre);
      const conversation = [...previousMessages, { role: "user" as const, text }, { role: "assistant" as const, text: result.reply, processSteps: creationProcessRef.current, plan: hasStoryDraft || result.awaitingConfirmation || result.projectCreated ? result.draft : undefined, quickReplies: result.awaitingConfirmation ? ["确认开始创作", "我想再调整一下"] : undefined }];
      setCreationChat(conversation);
      setCreationLiveReply("");
      setCreationPlan(result.draft);
      if (result.projectCreated) await openCreatedProject(result.projectCreated.projectId, result.projectCreated.jobId);
    } catch (e) {
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setCreationLiveReply(""); setError(message);
      setCreationChat((current) => [...current, { role: "assistant", text: `这次没有完成：${message}`, processSteps: creationProcessRef.current }]);
    }
    finally { setCreationChatBusy(false); }
  }

  async function sendProjectChat(message?: string) {
    if (!bundle) return;
    const text = (message ?? projectChatInput).trim();
    if (!text || projectChatBusy) return;
    setProjectChat((current) => [...current, { role: "user", text }]);
    setProjectChatInput(""); setProjectChatBusy(true); projectProcessRef.current = []; setProjectProcessSteps([]); setProjectLiveReply(""); setError("");
    try {
      const result = await streamApi<{ reply: string }>(`/api/projects/${bundle.id}/creative-chat`, { method: "POST", body: JSON.stringify({ message: text, history: projectChat }) }, (event) => {
        updateChatProcess(projectProcessRef, setProjectProcessSteps, event);
        if (event.type === "delta" && event.text) setProjectLiveReply((current) => current + event.text);
        if (event.type === "delta_reset") setProjectLiveReply("");
      });
      setProjectChat((current) => [...current, { role: "assistant", text: result.reply, processSteps: projectProcessRef.current }]);
      setProjectLiveReply("");
    } catch (e) {
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setProjectLiveReply(""); setError(message);
      setProjectChat((current) => [...current, { role: "assistant", text: `这次没有完成：${message}`, processSteps: projectProcessRef.current }]);
    }
    finally { setProjectChatBusy(false); }
  }

  async function regenerate() {
    if (!bundle || activeJobId) return;
    const hasExistingWork = bundle.episodes.some((episode) => episode.script.trim()) || bundle.characters.length > 0 || bundle.shots.length > 0;
    const hasUnsavedDraft = bundle.episodes.some((episode) => scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script);
    if ((hasExistingWork || hasUnsavedDraft) && !window.confirm(`重新生成会重建项目的剧本、人物与分镜，手动修改的剧本也可能被覆盖。${hasUnsavedDraft ? "当前还有未保存的剧本草稿，" : ""}请先导出或复制需要保留的内容。仍要继续吗？`)) return;
    setBusy("generation"); setError(""); setNotice("");
    try {
      const result = await api<{ jobId: string }>(`/api/projects/${bundle.id}/generate`, { method: "POST" });
      setActiveJobId(result.jobId); setActiveJobProjectId(bundle.id); setNotice("已开始重新生成创作资产。");
      setScriptDrafts((current) => { const next = { ...current }; bundle.episodes.forEach((episode) => delete next[episode.id]); return next; });
      await loadProject(bundle.id); await refreshProjects();
    } catch (e) { handleMissingModel(e); setError(e instanceof Error ? e.message : "无法启动生成任务"); setBusy(""); }
  }

  async function saveStoryBible(storyBible: StoryBible): Promise<boolean> {
    if (!bundle) return false;
    setBusy("story-bible"); setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}`, { method: "PATCH", body: JSON.stringify({ storyBible }) });
      await loadProject(bundle.id); setNotice(result.message || "故事圣经已保存。"); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "故事圣经保存失败"); return false; }
    finally { setBusy(""); }
  }

  async function saveScript(episode: EpisodeRecord, script: string, metadata?: Partial<Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">>) {
    if (!bundle) return;
    setBusy(`save-${episode.id}`); setError("");
    try {
      await api(`/api/episodes/${episode.id}`, { method: "PATCH", body: JSON.stringify({ ...metadata, script }) });
      await loadProject(bundle.id);
      setScriptDrafts((current) => { const next = { ...current }; delete next[episode.id]; return next; });
      setNotice("剧本已保存。");
    }
    catch (e) { setError(e instanceof Error ? e.message : "保存失败"); }
    finally { setBusy(""); }
  }

  async function reviseScript(episode: EpisodeRecord, instruction: string, currentScript: string): Promise<{ script: string; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    const result = await api<{ script: string; notes: string }>(`/api/episodes/${episode.id}`, { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentScript }) });
    return result;
  }

  async function saveCharacter(characterId: string, patch: Partial<CharacterRecord>): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-character-${characterId}`); setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}/characters/${characterId}`, { method: "PATCH", body: JSON.stringify(patch) });
      await loadProject(bundle.id); setNotice(result.message || "人物设定已保存。"); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "人物保存失败"); return false; }
    finally { setBusy(""); }
  }

  async function reviseCharacter(characterId: string, instruction: string, currentCharacter: Partial<CharacterRecord>): Promise<{ character: Partial<CharacterRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ character: Partial<CharacterRecord>; notes: string }>(`/api/projects/${bundle.id}/characters/${characterId}`, { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentCharacter }) });
  }

  async function saveShot(shotId: string, patch: Partial<ShotRecord>): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-shot-${shotId}`); setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}/shots/${shotId}`, { method: "PATCH", body: JSON.stringify(patch) });
      await loadProject(bundle.id); setNotice(result.message || "分镜已保存。"); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "分镜保存失败"); return false; }
    finally { setBusy(""); }
  }

  async function reviseShot(shotId: string, instruction: string, currentShot: Partial<ShotRecord>): Promise<{ shot: Partial<ShotRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ shot: Partial<ShotRecord>; notes: string }>(`/api/projects/${bundle.id}/shots/${shotId}`, { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentShot }) });
  }

  async function loadRevisions(assetType: AssetRevisionType, assetId: string): Promise<AssetRevisionRecord[]> {
    if (!bundle) return [];
    const result = await api<{ revisions: AssetRevisionRecord[] }>(`/api/projects/${bundle.id}/revisions?type=${assetType}&assetId=${encodeURIComponent(assetId)}`);
    return result.revisions;
  }

  async function restoreRevision(revisionId: string) {
    if (!bundle) return;
    const result = await api<{ assetType: AssetRevisionType; assetId: string; message: string }>(`/api/projects/${bundle.id}/revisions`, { method: "POST", body: JSON.stringify({ revisionId }) });
    await loadProject(bundle.id);
    if (result.assetType === "episode") {
      const restoredEpisode = bundle.episodes.find((episode) => episode.id === result.assetId);
      if (restoredEpisode) setScriptDrafts((current) => { const next = { ...current }; delete next[result.assetId]; return next; });
    }
    setNotice(result.message);
  }

  async function moveProjectToTrash(projectId: string) {
    if (!window.confirm("将项目移入回收站？项目、剧本和已生成素材都会保留，可从回收站恢复。")) return;
    try {
      await api(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify({ action: "trash" }) });
      if (window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) === projectId) window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
      setBundle(null); setShowNew(false); await Promise.all([refreshProjects("active"), refreshProjects("trash")]); setStudioModule("trash"); setNotice("项目已移入回收站，可以在 7 天内恢复。");
    } catch (e) { setError(e instanceof Error ? e.message : "移入回收站失败"); }
  }

  async function restoreProject(projectId: string) {
    try {
      await api(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify({ action: "restore" }) });
      await Promise.all([refreshProjects("trash"), refreshProjects("active")]); setNotice("项目已恢复到项目列表。");
    } catch (e) { setError(e instanceof Error ? e.message : "恢复项目失败"); }
  }

  async function openTrash() {
    window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE_KEY);
    setStudioModule("trash"); setShowNew(false); setBundle(null); setMobileNav(false); setError("");
    try { await refreshProjects("trash"); } catch (e) { setError(e instanceof Error ? e.message : "回收站读取失败"); }
  }

  async function permanentlyDeleteProject(projectId: string) {
    const target = trashedProjects.find((project) => project.id === projectId);
    if (!target || !window.confirm(`永久删除“${target.title}”？项目、剧本和本地生成素材都将无法恢复。`)) return;
    try {
      await api(`/api/projects/${projectId}`, { method: "PATCH", body: JSON.stringify({ action: "delete-permanent" }) });
      await refreshProjects("trash");
      setNotice("项目已永久删除。");
    } catch (e) { setError(e instanceof Error ? e.message : "永久删除失败"); }
  }

  async function generateImage(kind: "character" | "shot", id: string) {
    if (!bundle || activeJobId) return;
    setBusy(`${kind}-${id}`); setError("");
    let submitted = false;
    try {
      const route = kind === "character" ? `/api/projects/${bundle.id}/characters/${id}/image` : `/api/projects/${bundle.id}/shots/${id}/image`;
      const result = await api<{ jobId: string }>(route, { method: "POST" });
      submitted = true;
      setActiveJobId(result.jobId); setActiveJobProjectId(bundle.id); await loadProject(bundle.id);
      setNotice(kind === "character" ? "角色图任务已提交，可在运行记录查看实际模型和工具。" : "分镜关键帧任务已提交，可在运行记录查看实际模型和工具。");
    } catch (e) { handleMissingModel(e); setError(e instanceof Error ? e.message : "图片生成失败"); }
    finally { if (!submitted) setBusy(""); }
  }

  async function renderVideos(provider: "comfyui" | "video-model", shotIds?: string[]) {
    if (!bundle || activeJobId) return;
    setBusy("render"); setError("");
    try {
      const result = await api<{ jobId: string; shotCount: number }>(`/api/projects/${bundle.id}/render`, { method: "POST", body: JSON.stringify({ provider, shotIds }) });
      setActiveJobId(result.jobId); setActiveJobProjectId(bundle.id); setNotice(`已提交 ${result.shotCount} 个镜头的视频生成任务。`);
    } catch (e) { handleMissingModel(e); setError(e instanceof Error ? e.message : "无法启动视频生成"); setBusy(""); }
  }

  async function exportProject() {
    if (!bundle) return;
    const unsavedEpisode = bundle.episodes.find((episode) => scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script);
    if (unsavedEpisode) {
      setActiveEpisodeId(unsavedEpisode.id);
      if (scriptSectionRef.current) {
        scriptSectionRef.current.open = true;
        scriptSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      setNotice(`EP ${String(unsavedEpisode.number).padStart(2, "0")} 有未保存修改。先保存剧本，再导出项目创作包。`);
      return;
    }
    setBusy("export");
    try {
      const response = await fetch(`/api/projects/${bundle.id}/export`);
      if (!response.ok) throw new Error("导出失败");
      const blob = await response.blob(); const url = URL.createObjectURL(blob);
      const link = document.createElement("a"); link.href = url; link.download = `${bundle.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "OrangeComedy"}.json`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("项目创作包已导出为 JSON。");
    } catch (e) { setError(e instanceof Error ? e.message : "导出失败"); }
    finally { setBusy(""); }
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
    <main className="studio-shell">
      {mobileNav && <button className="sidebar-scrim" onClick={() => setMobileNav(false)} aria-label="关闭导航菜单" />}
      <aside id="studio-navigation" className={`sidebar ${mobileNav ? "sidebar-open" : ""}`} aria-label="主导航">
        <div className="brand-row">
          <div className="brand-mark"><span className="brand-sun" /><span className="brand-line" /></div>
          <div><div className="brand-name">orange<span>comedy</span></div><div className="brand-caption">AI DRAMA STUDIO</div></div>
          <button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="关闭菜单"><X size={18} /></button>
        </div>
        <div className="side-section-label">工作台</div>
        <button className={`side-link ${studioModule === "projects" ? "side-link-active" : ""}`} onClick={() => { setStudioModule("projects"); setMobileNav(false); }}>
          <ScanEye size={17} /> <span>项目工作台</span><span className="side-count">{projects.length}</span>
        </button>
        <div className="side-section-label side-section-spaced">创作工具</div>
        <button className={`side-link ${studioModule === "skills" ? "side-link-active" : ""}`} onClick={() => { setStudioModule("skills"); setMobileNav(false); }}>
          <Layers3 size={17} /> <span>Skill 模块</span><span className="side-count">{creativeSkills.length}</span>
        </button>
        <button className={`side-link ${studioModule === "models" ? "side-link-active" : ""}`} onClick={() => openSettings("vendors")}>
          <Server size={17} /> <span>模型与工具</span><span className="side-count">{providers.videoEngines.model || providers.text || providers.image ? "已连接" : "配置"}</span>
        </button>
        <div className="side-section-label side-section-spaced">管理</div>
        <button className={`side-link ${studioModule === "trash" ? "side-link-active" : ""}`} onClick={() => void openTrash()}>
          <Trash2 size={17} /> <span>回收站</span>{trashedProjects.length > 0 && <span className="side-count">{trashedProjects.length}</span>}
        </button>
        <div className="side-section-title"><span>最近项目</span><button className="mini-icon" onClick={() => startNewProject()} aria-label="新建项目"><Plus size={15} /></button></div>
        <div className="project-list">
          {projects.length === 0 && <div className="side-empty">你的故事从这里开始。</div>}
          {projects.map((project, index) => (
            <button key={project.id} className={`project-link ${bundle?.id === project.id ? "project-link-active" : ""}`} onClick={() => selectProject(project)}>
              <span className={`project-dot dot-${index % 4}`} />
              <span className="project-link-copy"><span>{project.title}</span><small>{project.status === "generating" ? "正在创作" : `${project.episodeCount} 集 · ${project.generationMode === "ai" ? "AI" : "Demo"}`}</small></span>
              {project.status === "generating" && <LoaderCircle className="spin" size={13} />}
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <button className="provider-card provider-card-button" onClick={() => openSettings("text")}>
            <div className="provider-card-head"><span className="provider-light" /> 模型配置</div>
            <div className="provider-row"><span>文本创作</span><b className={providers.text ? "online" : "offline"}>{providers.text ? "已配置" : "需配置"}</b></div>
            <div className="provider-row"><span>图像生成</span><b className={providers.image ? "online" : "offline"}>{providers.image ? "已配置" : "未配置"}</b></div>
            <div className="provider-row"><span>视频渲染</span><b className={providers.video ? "online" : "offline"}>{providers.videoEngines.comfyui && providers.videoEngines.model ? "双引擎已配置" : providers.videoEngines.comfyui ? "ComfyUI 已配置" : providers.videoEngines.model ? "视频模型已配置" : "未配置"}</b></div>
            <div className="provider-row"><span>MP4 合成</span><b className={providers.ffmpeg ? "online" : "offline"}>{providers.ffmpeg ? "FFmpeg 已配置" : "未配置"}</b></div>
            <span className="provider-settings-hint"><Settings2 size={12} /> 管理模型与工具</span>
          </button>
          <div className="profile-row"><div className="avatar-small">O</div><div><b>Orange Studio</b><small>本地创作空间</small></div><MoreHorizontal size={18} className="muted-icon" /></div>
        </div>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="打开菜单" aria-controls="studio-navigation" aria-expanded={mobileNav}><Menu size={20} /></button>
          <div className="breadcrumb"><span>OrangeComedy</span><span className="crumb-slash">/</span><b>{studioModule === "skills" ? "Skill 模块" : studioModule === "models" ? "模型与服务" : studioModule === "trash" ? "回收站" : showNew ? "新建短剧" : bundle?.title || "项目工作台"}</b></div>
          <div className="topbar-right"><span className="local-pill"><span /> 本地工作区</span><button className="settings-trigger" onClick={() => openSettings("text")}><Settings2 size={15} /> 模型与工具</button></div>
        </header>

        <div className={`content-scroll ${showNew && studioModule === "projects" ? "content-scroll-creation" : ""} ${bundle && studioModule === "projects" && !showNew ? "content-scroll-project" : ""} ${studioModule === "models" ? "content-scroll-models" : ""}`} ref={contentScrollRef}>
          {notice && <div className="toast toast-success" role="status"><Check size={15} />{notice}<button onClick={() => setNotice("")} aria-label="关闭提示"><X size={14} /></button></div>}
          {error && <div className="toast toast-error" role="alert"><AlertCircle size={15} />{error}<button onClick={() => setError("")} aria-label="关闭错误提示"><X size={14} /></button></div>}
          <div className={`module-view ${studioModule !== "projects" ? "module-view-hidden" : ""} ${showNew && studioModule === "projects" ? "module-view-new-project" : ""}`}>
          {loading ? <LoadingState /> : showNew ? <NewProjectForm key={creationPreset || "blank"} processSteps={creationProcessSteps} onCancel={() => { setShowNew(false); setBundle(null); }} chat={creationChat} chatInput={creationChatInput} onChatInputChange={setCreationChatInput} onSendChat={sendCreationChat} chatBusy={creationChatBusy} liveReply={creationLiveReply} /> : bundle ? (
            <>
              <section className="project-workspace-shell" key={bundle.id}>
                <header className="project-overview-header">
                  <div className="project-content-title-row"><div><div className="eyebrow"><span className="eyebrow-mark" />{bundle.generationMode === "ai" ? "AI 创作项目" : "Demo 项目"}</div><h1>{bundle.title}</h1></div>
                    <details className="project-actions-menu"><summary aria-label="项目操作"><MoreHorizontal size={17} /><span>项目操作</span></summary><div className="project-actions-popover">
                      <button onClick={exportProject} disabled={busy === "export"}><ArrowDownToLine size={14} />{busy === "export" ? "导出中…" : "导出项目"}</button>
                      <button onClick={regenerate} disabled={busy === "generation" || Boolean(activeJobId)}><RefreshCw size={14} className={busy === "generation" ? "spin" : ""} />{busy === "generation" || (activeJobId && busy === "task") ? "创作中…" : "重新生成项目"}</button>
                      <button className="is-destructive" onClick={() => void moveProjectToTrash(bundle.id)} disabled={Boolean(activeJobId)} title={activeJobId ? "任务运行中，完成后可移入回收站" : undefined}><Trash2 size={14} />移入回收站</button>
                    </div></details>
                  </div>
                  <div className="project-meta-row"><span><Clock3 size={14} />更新于 {formatDate(bundle.updatedAt)}</span><span><Film size={14} />{bundle.episodeCount} 集 · 每集约 {formatDuration(bundle.targetDuration)}</span><span><span className="meta-dot" />{bundle.aspectRatio} {bundle.aspectRatio === "9:16" ? "竖屏" : "横屏"}</span><span className={`status-chip status-${bundle.status}`}>{bundle.status === "generating" ? "创作进行中" : bundle.status === "failed" ? "上次生成失败" : bundle.status === "draft" ? "等待开始" : "创作资产已就绪"}</span></div>
                  {latestJob?.status === "failed" && <section className="project-failure-notice" role="alert"><div className="project-failure-copy"><b><AlertCircle size={15} />创作任务在「{jobLabel(latestJob)}」阶段中断</b><p>{latestJob.error || "查看执行记录了解中断位置和详细错误。已有故事方案仍保留，可以继续编辑。"}</p></div><div><button className="button button-ghost button-small" onClick={openExecutionDetails}><Workflow size={13} />查看记录</button><button className="button button-dark button-small" onClick={regenerate} disabled={Boolean(activeJobId) || busy === "generation"}><RefreshCw size={13} />重试</button></div></section>}
                  {(activeJobId || latestJob?.status === "running" || latestJob?.status === "queued") && <JobProgress job={bundle.jobs.find((job) => job.id === activeJobId) || latestJob} />}
                </header>
              <div className="project-dual-workspace">
                <CreativeChatPanel bundle={bundle} chat={projectChat} processSteps={projectProcessSteps} liveReply={projectLiveReply} chatInput={projectChatInput} onChatInputChange={setProjectChatInput} onSendChat={sendProjectChat} chatBusy={projectChatBusy} />
                <section className="project-content-module" aria-label="项目创作内容">
                  <div className="project-content-scroll">
                    <details className="project-content-section project-story-section" open>
                      <summary><span><BookOpen size={15} />故事大纲</span><small>{bundle.episodes.length} 集 · 故事梗概与整季走线</small><ChevronRight size={14} /></summary>
                      <Overview bundle={bundle} onSelectEpisode={openScriptForEpisode} onSaveStoryBible={saveStoryBible} />
                    </details>
                    <details className="project-content-section">
                      <summary><span><Palette size={15} />人物角色</span><small>{bundle.characters.length} 位 · 主角与配角设定</small><ChevronRight size={14} /></summary>
                      <CharactersWorkspace bundle={bundle} onGenerate={generateImage} onSave={saveCharacter} onRevise={reviseCharacter} onLoadRevisions={(id) => loadRevisions("character", id)} onRestoreRevision={restoreRevision} busy={busy} taskActive={Boolean(activeJobId)} imageConnected={providers.image} onConfigure={() => openSettings("image")} />
                    </details>
                    <details className="project-content-section">
                      <summary><span><Sparkles size={15} />钩子与伏笔</span><small>开场抓点 · 线索回收 · 集尾悬念</small><ChevronRight size={14} /></summary>
                      <HooksWorkspace bundle={bundle} onSelectEpisode={openScriptForEpisode} />
                    </details>
                    <details className="project-content-section" ref={scriptSectionRef}>
                      <summary><span><ScrollText size={15} />分集剧本</span><small>{bundle.episodes.filter((episode) => episode.script.trim()).length} / {bundle.episodes.length} 集已有剧本</small><ChevronRight size={14} /></summary>
                      <ScriptWorkspace bundle={bundle} activeEpisode={activeEpisode} activeEpisodeId={activeEpisode?.id ?? ""} setActiveEpisode={setActiveEpisodeId} draft={activeEpisode ? scriptDrafts[activeEpisode.id] ?? activeEpisode.script : ""} onDraftChange={(value) => { if (activeEpisode) setScriptDrafts((current) => ({ ...current, [activeEpisode.id]: value })); }} onSave={saveScript} onRevise={reviseScript} onLoadRevisions={(id) => loadRevisions("episode", id)} onRestoreRevision={restoreRevision} busy={busy} />
                    </details>
                    <details className="project-content-section">
                      <summary><span><ImagePlus size={15} />图片分镜</span><small>{bundle.shots.filter((shot) => shot.imagePath).length} / {bundle.shots.length} 张关键帧 · 图片模型</small><ChevronRight size={14} /></summary>
                      <StoryboardWorkspace bundle={bundle} onGenerateImage={generateImage} onSave={saveShot} onRevise={reviseShot} onLoadRevisions={(id) => loadRevisions("shot", id)} onRestoreRevision={restoreRevision} busy={busy} taskActive={Boolean(activeJobId)} imageConnected={providers.image} onConfigure={() => openSettings("image")} />
                    </details>
                    <details className="project-content-section">
                      <summary><span><Film size={15} />视频成片</span><small>{bundle.shots.filter((shot) => shot.videoPath).length} / {bundle.shots.length} 段已生成 · 视频模型 / ComfyUI</small><ChevronRight size={14} /></summary>
                      <PreviewWorkspace bundle={bundle} onRender={renderVideos} onCopyPrompt={copyPrompt} onSaveShot={saveShot} busy={busy} taskActive={Boolean(activeJobId)} videoConnected={providers.video} videoEngines={providers.videoEngines} ffmpegConnected={providers.ffmpeg} onConfigure={() => openSettings("video")} />
                    </details>
                    <details className="project-content-section" ref={traceSectionRef}>
                      <summary><span><Workflow size={15} />AI 执行记录</span><small>{bundle.jobs.length} 条任务记录</small><ChevronRight size={14} /></summary>
                      <WorkflowWorkspace bundle={bundle} skills={skills} />
                    </details>
                  </div>
                </section>
              </div>
              </section>
            </>
          ) : projects.length || trashedProjects.length ? <ProjectHome projects={visibleProjects} allProjects={projects} query={projectQuery} filter={homeFilter} trash={false} onQueryChange={setProjectQuery} onFilterChange={setHomeFilter} onNew={startNewProject} onSelect={selectProject} onTrash={moveProjectToTrash} onRestore={restoreProject} /> : <Welcome providers={providers} onNew={startNewProject} onConfigure={() => openSettings("text")} />}
          </div>
          <div className={`module-view ${studioModule !== "skills" ? "module-view-hidden" : ""}`}>
            <SkillsWorkspace skills={skills} onSkillsChange={setSkills} onNotice={setNotice} onError={setError} />
          </div>
          <div className={`module-view ${studioModule !== "trash" ? "module-view-hidden" : ""}`}>
            <TrashWorkspace projects={trashedProjects} onRestore={restoreProject} onDelete={permanentlyDeleteProject} onBack={() => { setStudioModule("projects"); }} />
          </div>
          <div className={`module-view ${studioModule !== "models" ? "module-view-hidden" : ""}`}>
            <ModelSettingsPage key={modelTab} initialTab={modelTab} initialRole="text" embedded onBack={() => { setStudioModule("projects"); }} />
          </div>
          <footer className="studio-footer"><span>ORANGECOMEDY</span><span>把灵感，拍成故事。</span><span>创作内容保存在当前本地数据目录</span></footer>
        </div>
      </section>
    </main>
  );
}

function LoadingState() {
  return <div className="center-state"><LoaderCircle className="spin" size={28} /><span>正在打开创作空间…</span></div>;
}

function AssetHistoryPanel({ assetId, title, onLoad, onRestore }: { assetId: string; title: string; onLoad: (id: string) => Promise<AssetRevisionRecord[]>; onRestore: (id: string) => Promise<void> }) {
  const [revisions, setRevisions] = useState<AssetRevisionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState("");
  useEffect(() => {
    let cancelled = false;
    onLoad(assetId).then((items) => { if (!cancelled) setRevisions(items); })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "读取版本失败。"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [assetId, onLoad]);
  async function restore(id: string) {
    if (!window.confirm("恢复到此版本？当前内容会先自动保存为一个新版本，可再次恢复。")) return;
    setRestoring(id); setError("");
    try { await onRestore(id); setRevisions(await onLoad(assetId)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "恢复失败。"); }
    finally { setRestoring(""); }
  }
  return <div className="asset-history-panel"><div className="asset-history-heading"><b><HistoryIcon size={13} /> {title}</b><span>最多保留最近 50 个已保存版本</span></div>{loading ? <small className="asset-history-empty">正在读取版本…</small> : error ? <small className="revision-error">{error}</small> : revisions.length ? <div className="asset-history-list">{revisions.map((revision) => <article key={revision.id}><div><b>{revision.summary}</b><time>{formatDate(revision.createdAt)}</time><small>{revision.assetType === "episode" ? String(revision.payload.script ?? "").length + " 字符" : "已保存内容快照"}</small></div><button className="button button-ghost button-small" onClick={() => void restore(revision.id)} disabled={Boolean(restoring)}><ArchiveRestore size={12} /> {restoring === revision.id ? "恢复中…" : "恢复"}</button></article>)}</div> : <small className="asset-history-empty">暂无历史版本。首次保存修改后，会自动保存修改前的内容。</small>}</div>;
}

function Welcome({ providers, onNew, onConfigure }: { providers: Providers; onNew: (preset?: CreationPresetId) => void; onConfigure: () => void }) {
  return <div className="welcome-screen">
    <div className="welcome-hero">
      <div className="welcome-copy"><div className="welcome-kicker"><Sparkles size={14} /> ORANGECOMEDY STUDIO</div>
        <h1 className="welcome-title">把一句灵感，<br /><span>变成可制作的短剧。</span></h1>
        <p>从故事架构、分集剧本到角色设定和镜头分镜，在一个工作台里完成创作与制作准备。</p>
        {providers.text ? <button className="button button-accent button-large" onClick={() => onNew()}><Plus size={18} /> 创建第一个项目 <ArrowRight size={16} /></button> : <button className="button button-accent button-large" onClick={onConfigure}><Settings2 size={16} /> 连接文本模型 <ArrowRight size={16} /></button>}
        <div className="welcome-reassurance"><ShieldCheck size={15} /> 项目保存在本地；仅在你配置并启动后才会请求模型服务。</div>
      </div>
      <aside className="setup-card"><div className="setup-card-head"><div><span>开始使用</span><h2>先完成必要配置</h2></div><span className={`setup-state ${providers.text ? "is-ready" : "is-needed"}`}>{providers.text ? "已配置" : "需要配置"}</span></div>
        <button className="setup-step setup-step-primary" onClick={onConfigure}><span className={providers.text ? "setup-check done" : "setup-check"}>{providers.text ? <Check size={13} /> : "1"}</span><span><b>文本模型 <small>必需</small></b><em>{providers.text ? "配置已存在；建议先测试实际生成" : "填写地址、模型 ID 和 API Key，然后测试"}</em></span><ArrowRight size={15} /></button>
        <div className="setup-step"><span className={`setup-check ${providers.image ? "done" : "optional"}`}>{providers.image ? <Check size={13} /> : "2"}</span><span><b>图像生成 <small>可选</small></b><em>{providers.image ? "配置已存在；建议先测试实际生成" : "后续可按需添加，用于生成角色图和关键帧"}</em></span><span className="setup-later">稍后</span></div>
        <div className="setup-step"><span className={`setup-check ${providers.video ? "done" : "optional"}`}>{providers.video ? <Check size={13} /> : "3"}</span><span><b>视频渲染 <small>可选</small></b><em>{providers.video ? `配置已存在：${[providers.videoEngines.comfyui && "ComfyUI", providers.videoEngines.model && "视频模型"].filter(Boolean).join(" + ")}；建议先测试渲染` : "后续可按需接入 ComfyUI 工作流或视频模型"}</em></span><span className="setup-later">稍后</span></div>
        <div className="setup-card-note"><CheckCircle2 size={14} /><span>不会用固定样例冒充真实模型输出。文本模型未连接时，项目创建会明确提示配置。</span></div>
      </aside>
    </div>
    <section className="welcome-showcase" aria-label="创作能力预览">
      <div className="showcase-copy"><span className="eyebrow"><span className="eyebrow-mark" /> CREATIVE PIPELINE</span><h2>从灵感到镜头，<br /><em>每一步都看得见。</em></h2><p>故事架构、剧本、人物、分镜和连续性审稿在同一条创作链路里运行。你可以随时暂停、编辑和继续。</p></div>
      <div className="showcase-steps">{creationPresets.slice(0, 3).map((preset, index) => <button key={preset.id} type="button" onClick={() => onNew(preset.id)}><span>{String(index + 1).padStart(2, "0")}</span><div><b>{preset.label}</b><small>{preset.detail}</small></div><ArrowRight size={14} /></button>)}</div>
    </section>
    <div className="welcome-steps"><div><span>01</span><b>私有创作空间</b><small>项目与产物保存在当前本地数据目录</small></div><div><span>02</span><b>模型由你选择</b><small>厂商凭据独立管理，生成前可实际测试</small></div><div><span>03</span><b>流程清晰可追溯</b><small>Skill、工具和每一步结果都有记录</small></div></div>
  </div>;
}

function trashExpiryLabel(deletedAt: string | null) {
  if (!deletedAt) return "将在 7 天后自动清理";
  const remaining = Math.max(0, Math.ceil((new Date(deletedAt).getTime() + 7 * 24 * 60 * 60 * 1000 - Date.now()) / (24 * 60 * 60 * 1000)));
  return remaining > 0 ? `还剩 ${remaining} 天自动删除` : "即将自动删除";
}

function TrashWorkspace({ projects, onRestore, onDelete, onBack }: { projects: ProjectRecord[]; onRestore: (id: string) => void; onDelete: (id: string) => void; onBack: () => void }) {
  return <div className="trash-workspace">
    <div className="trash-page-heading"><div><div className="eyebrow"><Trash2 size={13} /> 项目管理</div><h1>回收站</h1><p>移入回收站的项目会保留 7 天，期间可以恢复；到期后会自动永久删除本地数据和生成素材。</p></div><button className="button button-outline" onClick={onBack}><ArrowLeft size={15} /> 返回项目工作台</button></div>
    <div className="trash-policy-card"><div className="trash-policy-icon"><Clock3 size={18} /></div><div><b>自动清理策略</b><span>项目移入回收站后 7 天自动删除。永久删除会同时清理该项目关联的剧本、角色、分镜、任务记录和本地生成文件。</span></div><span className="trash-policy-badge">7 天保留期</span></div>
    <div className="trash-toolbar"><div><b>已删除项目</b><span>{projects.length} 个项目</span></div>{projects.length > 0 && <small>请确认后再执行永久删除，删除后无法恢复</small>}</div>
    {projects.length ? <div className="trash-project-list">{projects.map((project) => <article className="trash-project-card" key={project.id}><div className="trash-project-cover"><span className="project-cover-tag">{project.genre || "短剧项目"}</span><b>{project.title}</b><small>{project.episodeCount} 集 · {project.aspectRatio}</small></div><div className="trash-project-info"><div className="trash-project-title"><div><h2>{project.title}</h2><p>{project.storyBible?.logline || project.direction}</p></div><span className="trash-expiry"><Clock3 size={13} /> {trashExpiryLabel(project.deletedAt)}</span></div><div className="trash-project-meta"><span>移入时间：{project.deletedAt ? formatDate(project.deletedAt) : "—"}</span><span>内容完整保留，可恢复继续创作</span></div><div className="trash-project-actions"><button className="button button-outline button-small" onClick={() => onRestore(project.id)}><ArchiveRestore size={14} /> 恢复项目</button><button className="button button-danger button-small" onClick={() => onDelete(project.id)}><Trash2 size={14} /> 永久删除</button></div></div></article>)}</div> : <div className="trash-empty"><div className="trash-empty-icon"><Trash2 size={23} /></div><b>回收站是空的</b><span>移入回收站的项目会在这里保留 7 天。你可以在项目工作台中移入项目。</span><button className="button button-dark" onClick={onBack}><ArrowLeft size={14} /> 返回项目工作台</button></div>}
  </div>;
}

function ProjectHome({ projects, allProjects, query, filter, trash, onQueryChange, onFilterChange, onNew, onSelect, onTrash, onRestore }: { projects: ProjectRecord[]; allProjects: ProjectRecord[]; query: string; filter: HomeFilter; trash: boolean; onQueryChange: (value: string) => void; onFilterChange: (value: HomeFilter) => void; onNew: (preset?: CreationPresetId) => void; onSelect: (project: ProjectRecord) => void; onTrash: (id: string) => void; onRestore: (id: string) => void }) {
  const filters: Array<{ id: HomeFilter; label: string }> = [
    { id: "all", label: "全部" }, { id: "generating", label: "生成中" }, { id: "ready", label: "已就绪" }, { id: "draft", label: "草稿" }, { id: "failed", label: "需处理" },
  ];
  const statusLabel: Record<ProjectStatus, string> = { draft: "草稿", generating: "生成中", ready: "已就绪", failed: "需处理" };
  const counts: Record<HomeFilter, number> = { all: allProjects.length, generating: 0, ready: 0, draft: 0, failed: 0 };
  allProjects.forEach((project) => { counts[project.status] += 1; });
  return <div className="project-home">
    <div className="project-home-heading"><div><div className="eyebrow"><span className="eyebrow-mark" /> {trash ? "项目管理" : "工作区"}</div><h1>{trash ? "项目回收站" : "你的创作项目"}</h1><p>{trash ? "移入回收站的项目仍保留全部内容，可以恢复到项目列表。" : "集中查看进度，继续编辑，或从新的灵感开始。"}</p></div><div className="heading-actions">{trash ? <span className="small-chip">项目已移入回收站</span> : <button className="button button-accent" onClick={() => onNew()}><Plus size={16} /> 新建项目</button>}</div></div>
    {!trash && <section className="project-creation-hub" aria-label="快速开始创作">
      <div className="creation-hub-hero"><div className="creation-hub-copy"><span className="creation-hub-kicker"><Sparkles size={13} /> IDEA TO STORY</span><h2>一行灵感，<em>开启一部新剧。</em></h2><p>从故事架构到分集剧本、角色与分镜，在一条可追踪、可编辑的创作流程中完成。</p><button className="button button-dark" onClick={() => onNew()}><WandSparkles size={15} /> 从空白灵感开始 <ArrowRight size={14} /></button></div><div className="creation-hub-flow" aria-label="创作流程"><div><i>01</i><span><b>故事架构</b><small>世界观与分集主线</small></span></div><div><i>02</i><span><b>剧本与视觉</b><small>人物设定与镜头分镜</small></span></div><div><i>03</i><span><b>审阅与制作</b><small>连续性检查与导出</small></span></div></div></div>
      <div className="creation-preset-head"><b>从创作方向开始</b><span>预设只会填入可编辑的灵感与风格，不会自动提交任务</span></div>
      <div className="creation-preset-grid">{creationPresets.map((preset, index) => <button className={`creation-preset-card creation-preset-${index}`} key={preset.id} type="button" onClick={() => onNew(preset.id)}><span className="creation-preset-icon"><preset.icon size={16} /></span><span className="creation-preset-copy"><b>{preset.label}</b><small>{preset.detail}</small></span><ArrowRight size={14} /></button>)}</div>
    </section>}
    {!trash && <><div className="project-stats"><article><span>全部项目</span><b>{allProjects.length}</b><small>本地保存</small></article><article><span>进行中</span><b>{counts.generating}</b><small>任务运行中</small></article><article><span>已就绪</span><b>{counts.ready}</b><small>可继续编辑或导出</small></article><article><span>需要处理</span><b>{counts.failed + counts.draft}</b><small>草稿或失败项目</small></article></div>
    <div className="project-toolbar"><label className="project-search"><Search size={16} /><input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索项目名称、题材或故事方向" aria-label="搜索项目" />{query && <button onClick={() => onQueryChange("")} aria-label="清除搜索"><X size={14} /></button>}</label><div className="project-filters" aria-label="按项目状态筛选">{filters.map((item) => <button key={item.id} className={filter === item.id ? "project-filter selected" : "project-filter"} onClick={() => onFilterChange(item.id)}>{item.label}<span>{counts[item.id]}</span></button>)}</div></div></>}
    <div className="project-results-head"><h2>{trash ? "已移入回收站" : filter === "all" ? "所有项目" : filters.find((item) => item.id === filter)?.label}</h2><span>{projects.length} 个项目</span></div>
    {projects.length ? <div className="project-card-grid">{projects.map((project, index) => <article className="project-home-card" key={project.id}>
      <button className="project-home-open" onClick={() => !trash && onSelect(project)} disabled={trash} aria-label={trash ? `${project.title}，已在回收站` : `打开项目 ${project.title}`}><span className={`project-cover project-cover-${index % 4}`}><span className="project-cover-grain" /><span className="project-cover-tag">{project.genre || "短剧项目"}</span><span className="project-cover-title">{project.title}</span><span className="project-cover-meta">{project.aspectRatio} · {project.episodeCount} 集</span></span>
      <span className="project-card-body"><span className="project-card-status"><i className={`project-status-dot status-dot-${project.status}`} />{trash ? "已移入回收站" : statusLabel[project.status]}<small>{formatDate(project.updatedAt)}</small></span><b>{project.title}</b><span className="project-card-direction">{project.storyBible?.logline || project.direction}</span><span className="project-card-footer"><span>{project.episodeCount} 集 · 每集约 {formatDuration(project.targetDuration)}</span><span>{trash ? "内容已保留" : "打开项目"} <ArrowRight size={14} /></span></span></span></button>
      <div className="project-card-actions">{trash ? <button className="button button-outline button-small" onClick={() => onRestore(project.id)}><ArchiveRestore size={14} /> 恢复项目</button> : <button className="button button-ghost button-small" onClick={() => onTrash(project.id)}><Trash2 size={14} /> 移入回收站</button>}</div>
    </article>)}</div> : <div className="project-no-results"><FolderOpen size={24} /><b>{trash ? "回收站是空的" : allProjects.length ? "没有符合条件的项目" : "还没有项目"}</b><span>{trash ? "移入回收站的项目会保留在这里，支持恢复。" : allProjects.length ? "试试更短的关键词，或更换状态筛选。" : "创建第一个故事项目，生成后会显示在这里。"}</span>{!trash && allProjects.length === 0 && <button className="button button-dark" onClick={() => onNew()}><Plus size={15} /> 创建新项目</button>}</div>}
  </div>;
}

function NewProjectForm({ processSteps, onCancel, chat, chatInput, onChatInputChange, onSendChat, chatBusy, liveReply }: { processSteps: ChatProcessStep[]; onCancel: () => void; chat: ChatMessage[]; chatInput: string; onChatInputChange: (value: string) => void; onSendChat: (message?: string) => void; chatBusy: boolean; liveReply: string }) {
  const threadRef = useRef<HTMLDivElement>(null);
  useEffect(() => { threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" }); }, [chat.length, processSteps.length, liveReply.length]);
  return <div className="new-project-page">
    <button className="back-link" onClick={onCancel}><ArrowLeft size={15} /> 返回项目</button>
    <div className="new-project-header"><div className="eyebrow"><span className="eyebrow-mark" /> 新建创作</div><h1>和 AI 一起，<span>把故事聊清楚。</span></h1></div>
    <div className="creation-chat-panel creation-chat-primary">
      <div className="creation-chat-heading"><div><span className="eyebrow"><MessageCircle size={13} /> 故事创作对话</span><b>题材、人物、集数与视觉方向，都直接在对话里确认</b></div><span className="small-chip"><Bot size={13} /> {chatBusy ? "正在处理" : "创作对话"}</span></div>
      <div className="creative-chat-thread" ref={threadRef} aria-live="polite">
        {chat.map((item, index) => <CreativeChatBubble item={item} key={`${item.role}-${index}`} onQuickReply={onSendChat} disabled={chatBusy} />)}
        {chatBusy && <div className="creative-chat-message assistant is-pending"><span className="creative-chat-avatar"><Bot size={14} /></span><div><small>故事架构 Agent</small><p className={liveReply ? "chat-live-reply" : "chat-thinking"}>{liveReply || "正在连接文本模型…"}<i className="chat-live-caret" /></p><ChatProcessPanel steps={processSteps} busy /></div></div>}
      </div>
      <form className="creative-chat-composer" onSubmit={(event) => { event.preventDefault(); onSendChat(); }}><div className="creative-chat-input-wrap"><textarea value={chatInput} onChange={(event) => onChatInputChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSendChat(); } }} placeholder="描述你的故事想法，或回答 AI 刚才的问题…" maxLength={4000} /><span className="creative-chat-shortcut">Enter 发送 · Shift+Enter 换行</span></div><button className="button button-dark" type="submit" disabled={chatBusy || chatInput.trim().length < 2}><Send size={14} />发送</button></form>
    </div>
  </div>;
}

function JobProgress({ job }: { job?: JobRecord }) {
  if (!job) return null;
  const headline = job.status === "queued" ? "任务已排队" : job.kind === "creative" ? "正在生成创作资产" : job.kind === "video_render" ? "正在渲染视频" : "正在生成图像";
  return <div className="job-banner" role="status"><div className="job-orb"><LoaderCircle size={17} className="spin" /></div><div className="job-copy"><div><b>{headline}</b><span>{jobLabel(job)} · {job.events.at(-1)?.message || "正在准备"}</span></div><div className="progress-track"><i style={{ width: `${Math.max(job.progress, 4)}%` }} /></div></div><strong>{job.progress}%</strong></div>;
}

function ChatProcessPanel({ steps, busy }: { steps: ChatProcessStep[]; busy: boolean }) {
  if (!steps.length && !busy) return null;
  return <details className="chat-process-panel" open={busy} aria-label="这条消息的 AI 执行过程" aria-live="polite">
    <summary className="chat-process-heading"><span><Workflow size={14} /> 执行过程</span><small>{busy ? "步骤实时推送" : "本轮已完成"} · SSE</small><ChevronRight size={13} /></summary>
    <div className="chat-process-steps">{steps.map((step) => {
      const StatusIcon = step.status === "failed" ? AlertCircle : step.status === "running" ? LoaderCircle : CheckCircle2;
      return <div className={`chat-process-step is-${step.status}`} key={step.id}>
        <span className="chat-process-icon"><StatusIcon size={14} className={step.status === "running" ? "spin" : ""} /></span>
        <div className="chat-process-copy"><b>{step.title}</b><p>{step.detail}</p></div>
        {step.toolName && <code>{step.toolName}</code>}
      </div>;
    })}</div>
  </details>;
}

function CreationPlanCard({ plan }: { plan: CreationPlan }) {
  return <article className="creation-plan-card"><div className="creation-plan-heading"><span><BookOpen size={14} /> 故事方案</span><small>可继续对话调整</small></div><h3>{plan.title || "暂定剧名"}</h3><p>{plan.direction || "继续对话，逐步确认故事方向。"}</p><div className="creation-plan-tags">{plan.genre && <span>{plan.genre}</span>}{plan.episodeCount > 0 && <span>{plan.episodeCount} 集</span>}{plan.targetDuration > 0 && <span>每集约 {formatDuration(plan.targetDuration)}</span>}{plan.aspectRatio && <span>{plan.aspectRatio}</span>}</div><div className="creation-plan-details">{plan.tone && <p><b>情绪节奏</b>{plan.tone}</p>}{plan.visualStyle && <p><b>视觉方向</b>{plan.visualStyle}</p>}</div></article>;
}

function CreativeChatBubble({ item, onQuickReply, disabled = false }: { item: ChatMessage; onQuickReply?: (message: string) => void; disabled?: boolean }) {
  return <div className={`creative-chat-message ${item.role}`}>
    <span className="creative-chat-avatar">{item.role === "assistant" ? <Bot size={14} /> : <UserRound size={14} />}</span>
    <div className="creative-chat-content"><small>{item.role === "assistant" ? "故事架构 Agent" : "你"}</small><p>{item.text}</p>{item.plan && <CreationPlanCard plan={item.plan} />}{item.quickReplies?.length && onQuickReply ? <div className="creative-chat-suggestions" aria-label="快捷回复">{item.quickReplies.map((reply, index) => <button type="button" key={`${reply}-${index}`} disabled={disabled} className={index === 0 && /确认|开始/.test(reply) ? "is-primary" : ""} onClick={() => onQuickReply(reply)}>{reply}<ArrowRight size={12} /></button>)}</div> : null}{item.processSteps?.length ? <ChatProcessPanel steps={item.processSteps} busy={false} /> : null}</div>
  </div>;
}

function WorkflowWorkspace({ bundle, skills }: { bundle: ProjectBundle; skills: SkillDefinition[] }) {
  const job = bundle.jobs[0];
  const events = job?.events ?? [];
  const usedSkills = new Set(events.flatMap((event) => event.skillId ? [event.skillId] : []));
  const tools = [...new Set(events.flatMap((event) => event.toolName ? [event.toolName] : []))];
  const providers = [...new Set(events.flatMap((event) => event.provider ? [event.provider] : []))];
  const skillRows = [
    ...skills.filter((skill) => skill.active || usedSkills.has(skill.id)),
    ...[...usedSkills].filter((id) => !skills.some((skill) => skill.id === id)).map((id) => {
      const event = events.find((item) => item.skillId === id);
      return { id, name: event?.agentName ?? id, agent: "历史自定义版本", description: "该项目运行时使用的 Skill；技能库配置此后可能已调整。", active: false };
    }),
  ];
  return <div className="workflow-workspace">
    <div className="section-heading"><div><div className="eyebrow">AGENT RUN TRACE</div><h2>Agent 运行记录</h2><p>这里展示已实际执行的模型调用、Skills、工具和本地写入操作，不是预设的演示轨迹。</p></div><span className={`small-chip ${job?.status === "completed" ? "trace-ready" : ""}`}><Workflow size={14} />{job ? job.status === "completed" ? "已完成" : job.status === "failed" ? "运行失败" : job.status === "running" ? "运行中" : "排队中" : "尚未运行"}</span></div>
    <section className="trace-summary-grid"><article className="trace-summary-card"><span>本次 Skill</span><b>{usedSkills.size} <small>/ {creativeSkills.length}</small></b><p>{usedSkills.size ? "显示在下方运行轨迹" : "配置模型并启动创作后记录"}</p></article><article className="trace-summary-card"><span>本次工具</span><b>{tools.length}</b><p>{tools.slice(0, 2).join(" · ") || "尚无已执行工具"}</p></article><article className="trace-summary-card"><span>服务提供商</span><b>{providers.length}</b><p>{providers.join(" · ") || "尚无模型调用记录"}</p></article></section>
    <div className="trace-layout"><section className="trace-card"><div className="trace-card-heading"><div><Bot size={16} /><b>Skills 使用情况</b></div><span>当前版本与运行记录</span></div><div className="skill-run-list">{skillRows.map((skill, index) => <article className="skill-run-item" key={skill.id}><span className={`skill-step ${usedSkills.has(skill.id) ? "skill-used" : ""}`}>{usedSkills.has(skill.id) ? <Check size={13} /> : String(index + 1).padStart(2, "0")}</span><div><b>{skill.name}</b><span>{skill.agent}</span><p>{skill.description}</p></div><small className={usedSkills.has(skill.id) ? "skill-state-used" : skill.active ? "skill-state-current" : "skill-state-idle"}>{usedSkills.has(skill.id) ? "本次已调用" : skill.active ? "当前启用" : "备用版本"}</small></article>)}</div></section>
      <section className="trace-card"><div className="trace-card-heading"><div><Wrench size={16} /><b>实际工具调用</b></div><span>{events.length} 条日志</span></div>{events.length ? <div className="trace-event-list">{events.slice().reverse().map((event) => <article className="trace-event" key={event.id}><span className={`trace-event-dot event-${event.status}`} /><div className="trace-event-content"><div className="trace-event-title"><b>{event.agentName || jobLabel(job)}</b><time>{formatDate(event.createdAt)}</time></div><p>{event.message}</p><div className="trace-tags">{event.skillId && <span><Bot size={11} />{skills.find((skill) => skill.id === event.skillId)?.name ?? event.agentName ?? event.skillId}</span>}{event.toolName && <span><Wrench size={11} />{event.toolName}</span>}{event.provider && <span><Server size={11} />{event.provider}</span>}</div>{event.detail && <small>{event.detail}</small>}</div></article>)}</div> : <div className="trace-empty"><Workflow size={22} /><b>还没有运行记录</b><span>第一次生成后，这里会展示真实模型请求与数据保存轨迹。</span></div>}</section></div>
    <div className="trace-disclaimer"><ShieldCheck size={14} /><span>模型输出由所选服务返回；运行日志记录调用类型和服务，不会记录 API Key 或完整私密提示内容。</span></div>
  </div>;
}

type SkillDraft = Pick<SkillDefinition, "id" | "stageId" | "name" | "agent" | "description" | "instructions">;
type SkillStage = (typeof creativeSkills)[number];

function SkillsWorkspace({ skills, onSkillsChange, onNotice, onError }: { skills: SkillDefinition[]; onSkillsChange: (skills: SkillDefinition[]) => void; onNotice: (message: string) => void; onError: (message: string) => void }) {
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<SkillDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const stages = creativeSkills as readonly SkillStage[];
  const selected = skills.find((skill) => skill.id === selectedId) ?? skills.find((skill) => skill.active) ?? skills[0] ?? null;
  const panelDraft = editing ? draft : selected ? { id: selected.id, stageId: selected.stageId, name: selected.name, agent: selected.agent, description: selected.description, instructions: selected.instructions } : null;

  const customCount = skills.filter((skill) => skill.source === "custom").length;
  const activeCount = skills.filter((skill) => skill.active).length;

  function chooseSkill(id: string) { setEditing(false); setSelectedId(id); }

  function startNewSkill(stageId = stages[0].id) {
    setSelectedId("");
    setEditing(true);
    setDraft({
      id: "", stageId, name: "新建自定义 Skill", agent: "自定义创作 Agent",
      description: "为这个创作环节定义专属职责。",
      instructions: "请为本模块补充创作偏好、表达风格或额外检查项。不要覆盖内置 Skill 的输出结构、质量门槛与连续性要求。",
    });
  }

  function duplicateSelected() {
    if (!selected) return;
    setDraft({
      ...selected, id: "", name: selected.name + "（自定义）",
      instructions: selected.customInstructions || "补充本模块的专属偏好、表达风格或额外检查项。\n\n请勿改写内置规范、当前任务要求或 JSON 输出结构。",
    });
    setEditing(true);
  }

  async function saveSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    onError("");
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: draft.id ? "update" : "create", ...draft }),
      });
      const savedSkill = draft.id
        ? result.skills.find((skill) => skill.id === draft.id)
        : result.skills.find((skill) => skill.stageId === draft.stageId && skill.source === "custom" && skill.active);
      onSkillsChange(result.skills);
      setSelectedId(savedSkill?.id ?? "");
      setEditing(false);
      onNotice(savedSkill ? "「" + savedSkill.name + "」已保存" + (savedSkill.active ? "并设为当前版本。" : "。") : "Skill 已保存。");
    } catch (error) {
      onError(error instanceof Error ? error.message : "Skill 保存失败");
    } finally { setSaving(false); }
  }

  async function activateSkill(skill: SkillDefinition) {
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", { method: "POST", body: JSON.stringify({ action: "activate", id: skill.id }) });
      onSkillsChange(result.skills);
      onNotice("「" + skill.name + "」已设为「" + (stages.find((stage) => stage.id === skill.stageId)?.name ?? "工作流") + "」模块当前使用的 Skill。");
    } catch (error) { onError(error instanceof Error ? error.message : "无法启用该 Skill"); }
  }

  async function removeSkill(skill: SkillDefinition) {
    if (skill.source !== "custom" || !window.confirm("确定删除「" + skill.name + "」吗？此操作不会影响已保存的项目运行记录。")) return;
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", { method: "POST", body: JSON.stringify({ action: "delete", id: skill.id }) });
      const fallback = result.skills.find((item) => item.stageId === skill.stageId && item.active);
      onSkillsChange(result.skills);
      setSelectedId(fallback?.id ?? "");
      setEditing(false);
      onNotice("「" + skill.name + "」已删除；该模块已切回默认 Skill。");
    } catch (error) { onError(error instanceof Error ? error.message : "无法删除 Skill"); }
  }

  function cancelEditing() { setEditing(false); if (!selected && skills[0]) setSelectedId(skills[0].id); }
  function patchDraft(patch: Partial<SkillDraft>) {
    setDraft((current) => current ? { ...current, ...patch } : current);
  }

  return <section className="skills-workspace">
    <header className="module-heading skill-module-heading">
      <div><div className="eyebrow"><span className="eyebrow-mark" /> 创作模块 <span className="eyebrow-divider">·</span> PROMPT LIBRARY</div><h1>Skills 工作台</h1><p>按制作环节组织 Agent 能力。每个环节都有一个当前生效版本，创建自定义 Skill 后可以随时切换。</p></div>
      <button className="button button-accent" onClick={() => startNewSkill(selected?.stageId ?? stages[0].id)}><FilePlus2 size={16} /> 新建自定义 Skill</button>
    </header>

    <div className="skill-stat-grid">
      <article><span>工作流模块</span><b>{stages.length}</b><small>故事到连续性审稿</small></article>
      <article><span>当前生效</span><b>{activeCount}<small> / {stages.length}</small></b><small>每个环节独立选择</small></article>
      <article><span>我的 Skill</span><b>{customCount}</b><small>保存在本地数据库</small></article>
    </div>

    <section className="skill-flow-module">
      <div className="module-section-heading"><div><span>工作流总览</span><h2>从创意到可制作分镜</h2></div><span className="skill-current-note"><CircleCheck size={14} /> 当前执行配置</span></div>
      <div className="skill-flow-grid">{stages.map((stage, index) => {
        const activeSkill = skills.find((skill) => skill.stageId === stage.id && skill.active);
        return <button key={stage.id} className="skill-flow-card" onClick={() => activeSkill && chooseSkill(activeSkill.id)}>
          <span className="skill-flow-index">{String(index + 1).padStart(2, "0")}</span><span className="skill-flow-icon"><Bot size={16} /></span>
          <span className="skill-flow-copy"><small>{stage.agent}</small><b>{stage.name}</b><em>{activeSkill?.name ?? "读取中…"}</em></span>
          <span className="skill-flow-active"><i /> 生效中</span>{index < stages.length - 1 && <ChevronRight className="skill-flow-chevron" size={15} />}
        </button>;
      })}</div>
    </section>

    <section className="upstream-skill-module" aria-labelledby="upstream-skill-title">
      <div className="upstream-skill-heading">
        <div><span>OPEN SOURCE SKILL ADAPTATION</span><h2 id="upstream-skill-title">已复用的开源技能</h2><p>参考 drama-skills 的 12 项能力，已适配的方法合并到上方五个可编辑 Skill 中；受当前功能限制的能力也在此列明。</p></div>
        <a href="https://github.com/zenstory-ai/drama-skills" target="_blank" rel="noreferrer">查看上游仓库 <ArrowRight size={13} /></a>
      </div>
      <div className="upstream-skill-grid">{upstreamSkillReuse.map((item) => <article className="upstream-skill-item" key={item.id}>
        <div className="upstream-skill-item-top"><b>{item.name}</b><span className={item.integrated ? "upstream-status-integrated" : "upstream-status-limited"}>{item.integrated ? "方法已复用" : "功能暂不支持"}</span></div>
        <small>{item.id} · {item.area}</small><p>{item.detail}</p>
      </article>)}</div>
      <div className="upstream-skill-license">许可：MIT <span>·</span> 原始许可与版权声明见 <code>skills/licenses/zenstory-drama-skills-MIT.txt</code></div>
    </section>

    <div className="skill-manager">
      <aside className="skill-library-card">
        <div className="skill-library-heading"><div><span>SKILL LIBRARY</span><b>技能库</b></div><button className="icon-button" onClick={() => startNewSkill(selected?.stageId ?? stages[0].id)} aria-label="新建 Skill"><Plus size={17} /></button></div>
        {!skills.length ? <div className="skill-library-loading"><LoaderCircle className="spin" size={18} /> 正在读取技能库</div> : stages.map((stage, stageIndex) => <div className="skill-library-group" key={stage.id}>
          <div className="skill-library-group-title"><span>{String(stageIndex + 1).padStart(2, "0")}</span><b>{stage.name}</b><button onClick={() => startNewSkill(stage.id)} aria-label={"为" + stage.name + "新建 Skill"}><Plus size={13} /></button></div>
          {skills.filter((skill) => skill.stageId === stage.id).map((skill) => <button key={skill.id} className={"skill-library-item" + (selected?.id === skill.id && (!editing || selectedId === skill.id) ? " selected" : "")} onClick={() => chooseSkill(skill.id)}>
            <span className="skill-library-item-icon"><Bot size={15} /></span><span className="skill-library-item-copy"><b>{skill.name}</b><small>{skill.source === "custom" ? "自定义版本" : "内置默认"}</small></span>
            {skill.active && <span className="skill-library-live">当前</span>}
          </button>)}
        </div>)}
      </aside>

      <section className="skill-editor-card">
        {!panelDraft ? <div className="skill-editor-empty"><Layers3 size={26} /><b>选择一个 Skill 模块</b><span>查看当前使用版本，或新建自定义 Skill。</span></div> : <>
          <div className="skill-editor-heading"><div><div className="skill-editor-kicker"><span>{stages.find((stage) => stage.id === panelDraft.stageId)?.name ?? "工作流模块"}</span><span>·</span><span>{panelDraft.id ? (selected?.source === "custom" ? "自定义 Skill" : "内置 Skill") : "新版本草稿"}</span></div><h2>{editing ? (panelDraft.id ? "编辑自定义 Skill" : "创建 Skill 版本") : panelDraft.name}</h2><p>{editing ? "自定义内容会叠加在内置规范之上；阶段要求与输出结构始终优先。" : selected?.description}</p></div>
            {selected?.active && !editing && <span className="skill-live-badge"><CircleCheck size={14} /> 当前执行版本</span>}
          </div>

          {editing && draft ? <form className="skill-edit-form" onSubmit={saveSkill}>
            <div className="skill-form-grid">
              <label><span>所属工作流模块</span><select value={draft.stageId} onChange={(event) => patchDraft({ stageId: event.target.value as SkillDefinition["stageId"] })}>{stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>
              <label><span>Skill 名称</span><input value={draft.name} maxLength={60} onChange={(event) => patchDraft({ name: event.target.value })} required /></label>
              <label><span>Agent 角色</span><input value={draft.agent} maxLength={60} onChange={(event) => patchDraft({ agent: event.target.value })} required /></label>
              <label><span>功能简介</span><input value={draft.description} maxLength={240} onChange={(event) => patchDraft({ description: event.target.value })} required /></label>
            </div>
            <label className="skill-instructions-label"><span>自定义补充指令 <small>只添加偏好，不替代固定规范 · 最多 20,000 字符</small></span><textarea value={draft.instructions} maxLength={20_000} onChange={(event) => patchDraft({ instructions: event.target.value })} required /></label>
            <div className="skill-editor-actions"><span>内置输出结构、质量规则和当前任务范围始终保留。</span><div><button type="button" className="button button-ghost" onClick={cancelEditing}>取消</button><button type="submit" className="button button-accent" disabled={saving}><Save size={15} /> {saving ? "保存中…" : "保存并启用"}</button></div></div>
          </form> : selected ? <>
            <div className="skill-detail-grid"><div><span>执行角色</span><b>{selected.agent}</b></div><div><span>所属模块</span><b>{stages.find((stage) => stage.id === selected.stageId)?.name}</b></div><div><span>版本类型</span><b>{selected.source === "custom" ? "自定义" : "内置默认"}</b></div></div>
            {selected.source === "custom" ? <>
              <div className="skill-readonly-label"><span>固定内置规范</span><small>始终执行，不受自定义 Skill 覆盖</small></div><pre className="skill-instructions-preview">{selected.baseInstructions}</pre>
              <div className="skill-readonly-label"><span>自定义补充指令</span><small>仅在与固定规范兼容时生效</small></div><pre className="skill-instructions-preview skill-custom-instructions-preview">{selected.customInstructions || "（没有额外补充；使用内置规范）"}</pre>
            </> : <><div className="skill-readonly-label"><span>固定内置规范</span><small>此模块的基础规则</small></div><pre className="skill-instructions-preview">{selected.baseInstructions}</pre></>}
            <div className="skill-editor-actions"><span>{selected.active ? "固定规范与自定义补充会用于之后启动的任务。" : "切换版本只影响之后新启动的任务。"}</span><div>
              {selected.source === "custom" ? <><button type="button" className="button button-ghost skill-delete-button" onClick={() => void removeSkill(selected)}><Trash2 size={14} /> 删除</button><button type="button" className="button button-outline" onClick={() => { setDraft({ id: selected.id, stageId: selected.stageId, name: selected.name, agent: selected.agent, description: selected.description, instructions: selected.customInstructions ?? "" }); setEditing(true); }}><PenLine size={14} /> 编辑</button></> : <button type="button" className="button button-outline" onClick={duplicateSelected}><Plus size={14} /> 复制并自定义</button>}
              {!selected.active && <button type="button" className="button button-accent" onClick={() => void activateSkill(selected)}><Check size={14} /> 设为当前使用</button>}
            </div></div>
          </> : <div className="skill-editor-empty"><Layers3 size={26} /><b>新建自定义 Skill</b><span>填写角色指令，并指定它服务的工作流模块。</span></div>}
        </>}
      </section>
    </div>
    <div className="skill-module-footnote"><ShieldCheck size={14} /><span>技能配置只影响之后启动的任务；既有项目和运行记录保持不变。自定义 Skill 与项目数据一起保存在本地 SQLite。</span></div>
  </section>;
}

function CreativeChatPanel({ bundle, chat, processSteps, liveReply, chatInput, onChatInputChange, onSendChat, chatBusy }: { bundle: ProjectBundle; chat: ChatMessage[]; processSteps: ChatProcessStep[]; liveReply: string; chatInput: string; onChatInputChange: (value: string) => void; onSendChat: (message?: string) => void; chatBusy: boolean }) {
  const threadRef = useRef<HTMLDivElement>(null);
  const job = bundle.jobs[0];
  useEffect(() => { threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" }); }, [chat.length, processSteps.length, liveReply.length]);
  return <section className="creative-command-center">
    <div className="creative-command-head"><div><span className="eyebrow"><MessageCircle size={13} /> CREATIVE CONVERSATION</span><h2>故事共创</h2><p>聊人物、冲突和每集节奏，成果会整理在右侧。</p></div><span className={`creative-status ${job?.status === "failed" ? "is-error" : job?.status === "completed" ? "is-ready" : ""}`}><i />{job?.status === "running" ? "AI 正在创作" : job?.status === "failed" ? "需要处理" : job?.status === "completed" ? "创作已完成" : "等待你的指令"}</span></div>
    <div className="creative-command-body"><div className="creative-chat-thread" ref={threadRef} aria-live="polite">{chat.length ? chat.map((item, index) => <CreativeChatBubble item={item} key={`${item.role}-${index}`} onQuickReply={onSendChat} disabled={chatBusy} />) : <div className="creative-chat-empty"><Bot size={22} /><b>还没有对话</b><span>可以先问：这个故事的主角应该有什么秘密？</span></div>}{chatBusy && <div className="creative-chat-message assistant is-pending"><span className="creative-chat-avatar"><Bot size={14} /></span><div><small>故事架构 Agent</small><p className={liveReply ? "chat-live-reply" : "chat-thinking"}>{liveReply || "正在读取项目上下文并连接文本模型…"}<i className="chat-live-caret" /></p><ChatProcessPanel steps={processSteps} busy /></div></div>}</div><form className="creative-chat-composer" onSubmit={(event) => { event.preventDefault(); onSendChat(); }}><div className="creative-chat-input-wrap"><textarea value={chatInput} onChange={(event) => onChatInputChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSendChat(); } }} placeholder="告诉 AI 你想调整什么：人物关系、主线冲突、每集节奏……" maxLength={4000} /><span className="creative-chat-shortcut">Enter 发送 · Shift+Enter 换行</span></div><button className="button button-dark" type="submit" disabled={chatBusy || chatInput.trim().length < 2}><Send size={14} />发送</button></form></div>
  </section>;
}

function Overview({ bundle, onSelectEpisode, onSaveStoryBible }: { bundle: ProjectBundle; onSelectEpisode: (id: string) => void; onSaveStoryBible: (storyBible: StoryBible) => Promise<boolean> }) {
  const [editingBible, setEditingBible] = useState(false);
  const [bibleDraft, setBibleDraft] = useState<StoryBible>(() => bundle.storyBible ?? { logline: "", world: "", seasonArc: "", visualContract: "", audience: "" });
  const [bibleSaving, setBibleSaving] = useState(false);
  async function saveBible() { setBibleSaving(true); if (await onSaveStoryBible(bibleDraft)) setEditingBible(false); setBibleSaving(false); }
  return <div className="overview-content">
    <section className="story-plan-card">
      <div className="story-plan-heading"><span>整季设定</span><div className="story-plan-actions"><button className="button button-ghost button-small" onClick={() => { if (!editingBible) setBibleDraft(bundle.storyBible ?? { logline: "", world: "", seasonArc: "", visualContract: "", audience: "" }); setEditingBible((open) => !open); }}><Pencil size={13} />{editingBible ? "取消编辑" : "编辑"}</button></div></div>
      {editingBible ? <div className="bible-editor"><label>一句话梗概<textarea value={bibleDraft.logline} onChange={(event) => setBibleDraft({ ...bibleDraft, logline: event.target.value })} /></label><label>世界规则<textarea value={bibleDraft.world} onChange={(event) => setBibleDraft({ ...bibleDraft, world: event.target.value })} /></label><label>整季主线与起伏<textarea value={bibleDraft.seasonArc} onChange={(event) => setBibleDraft({ ...bibleDraft, seasonArc: event.target.value })} /></label><label>视觉风格与制作约束<textarea value={bibleDraft.visualContract} onChange={(event) => setBibleDraft({ ...bibleDraft, visualContract: event.target.value })} /></label><label>目标受众<input value={bibleDraft.audience} onChange={(event) => setBibleDraft({ ...bibleDraft, audience: event.target.value })} /></label><div className="bible-editor-actions"><span>保存后会用于后续剧本修订与画面生成。</span><button className="button button-dark button-small" onClick={() => void saveBible()} disabled={bibleSaving}><Save size={13} />{bibleSaving ? "保存中…" : "保存故事方案"}</button></div></div> : <>
        <div className="story-outline-summary"><span>故事梗概</span><p>{bundle.storyBible?.logline || bundle.direction || "和 AI 聊聊你的故事方向，确认后会在这里整理方案。"}</p></div>
        <section className="season-arc-section"><div className="story-section-label"><span>整季故事线</span><small>主角变化 · 核心冲突 · 结局走向</small></div><p>{bundle.storyBible?.seasonArc || "故事主线生成后显示在这里。"}</p></section>
        <details className="story-world-details"><summary><span>世界设定与视觉规则</span><small>展开查看制作连续性设定</small><ChevronRight size={14} /></summary><div><p>{bundle.storyBible?.world || "等待补充故事世界规则。"}</p><p>{bundle.storyBible?.visualContract || bundle.visualStyle || "等待补充视觉方向。"}</p>{bundle.storyBible?.audience && <p><b>目标受众</b>{bundle.storyBible.audience}</p>}</div></details>
      </>}
    </section>
    <section className="episode-outline-section"><div className="episode-outline-heading"><div><h3>分集大纲</h3><p>按集查看故事推进；需要细改时打开对应剧本。</p></div><span className="small-chip">{bundle.episodes.length} 集</span></div>
      {bundle.episodes.length ? <div className="episode-outline-list">{bundle.episodes.map((episode) => <details className="episode-outline-item" key={episode.id}><summary><span className="episode-outline-number">{String(episode.number).padStart(2, "0")}</span><span className="episode-outline-title"><b>{episode.title}</b><small>{episode.script.trim() ? "已有剧本 · 可查看和修改" : "尚无剧本文本 · 先查看分集大纲"}</small></span><span className="episode-outline-cta">查看大纲 <ChevronRight size={14} /></span></summary><div className="episode-outline-body"><p>{episode.outline || "本集大纲尚未生成。"}</p><div className="episode-outline-beats"><div><span>开场钩子</span><p>{episode.hook || "尚未补充"}</p></div><div><span>人物 / 故事伏笔</span><p>{episode.foreshadowing || "尚未补充"}</p></div><div><span>集尾推进</span><p>{episode.cliffhanger || "尚未补充"}</p></div></div><button className="text-action" onClick={() => onSelectEpisode(episode.id)}>打开并编辑本集剧本 <ArrowRight size={14} /></button></div></details>)}</div> : <div className="empty-panel"><BookOpen size={20} />完成与 AI 的故事讨论后，整季大纲和分集内容会显示在这里。</div>}
    </section>
    {bundle.review?.issues?.length ? <details className="story-review-disclosure"><summary><span><ScanEye size={14} />连贯性审阅</span><b>{bundle.review.issues.length} 项待检查</b><ChevronRight size={14} /></summary><div className="issue-list">{bundle.review.issues.map((issue, index) => <div className="issue-row" key={index}><span className={`severity severity-${issue.severity}`} /> <div><b>{issue.issue}</b><p>{issue.evidence} · 建议：{issue.suggestion}</p></div><small>{issue.category}</small></div>)}</div></details> : null}
  </div>;
}

function HooksWorkspace({ bundle, onSelectEpisode }: { bundle: ProjectBundle; onSelectEpisode: (id: string) => void }) {
  return <div className="hooks-workspace">
    {bundle.episodes.length ? <div className="hooks-episode-list">{bundle.episodes.map((episode) => <article className="hooks-episode-card" key={episode.id}><header><span>EP {String(episode.number).padStart(2, "0")}</span><h3>{episode.title}</h3><button className="button button-ghost button-small" onClick={() => onSelectEpisode(episode.id)}><Pencil size={13} />编辑本集</button></header><div className="hooks-beat-grid"><div><small>开场钩子</small><p>{episode.hook || "暂未填写开场钩子"}</p></div><div><small>伏笔与回收</small><p>{episode.foreshadowing || "暂未填写伏笔或回收计划"}</p></div><div><small>集尾悬念</small><p>{episode.cliffhanger || "暂未填写集尾悬念"}</p></div></div></article>)}</div> : <div className="empty-panel"><Sparkles size={22} />完成故事讨论后，按集整理的钩子与伏笔会显示在这里。</div>}
  </div>;
}

function ScriptWorkspace({ bundle, activeEpisode, activeEpisodeId, setActiveEpisode, draft, onDraftChange, onSave, onRevise, onLoadRevisions, onRestoreRevision, busy }: { bundle: ProjectBundle; activeEpisode: EpisodeRecord | null; activeEpisodeId: string; setActiveEpisode: (id: string) => void; draft: string; onDraftChange: (value: string) => void; onSave: (episode: EpisodeRecord, text: string, metadata?: Partial<Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">>) => void; onRevise: (episode: EpisodeRecord, instruction: string, currentScript: string) => Promise<{ script: string; notes: string }>; onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>; onRestoreRevision: (id: string) => Promise<void>; busy: string }) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [revisionDraft, setRevisionDraft] = useState<{ script: string; notes: string } | null>(null);
  const [revisionError, setRevisionError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [episodeMetaDraft, setEpisodeMetaDraft] = useState(() => activeEpisode ? { title: activeEpisode.title, hook: activeEpisode.hook, outline: activeEpisode.outline, foreshadowing: activeEpisode.foreshadowing ?? "", cliffhanger: activeEpisode.cliffhanger } : { title: "", hook: "", outline: "", foreshadowing: "", cliffhanger: "" });
  const dirty = Boolean(activeEpisode && draft !== activeEpisode.script);
  const metaDirty = Boolean(activeEpisode && Object.entries(episodeMetaDraft).some(([key, value]) => value !== activeEpisode[key as keyof EpisodeRecord]));
  async function requestRevision() {
    if (!activeEpisode || instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true); setRevisionError(""); setRevisionDraft(null);
    try { setRevisionDraft(await onRevise(activeEpisode, instruction.trim(), draft)); }
    catch (error) { setRevisionError(error instanceof Error ? error.message : "生成修改稿失败。"); }
    finally { setRevisionBusy(false); }
  }
  return <div className="script-workspace">
    <div className="script-layout"><aside className="episode-rail"><div className="rail-label">分集目录</div>{bundle.episodes.map((episode) => <button key={episode.id} className={activeEpisodeId === episode.id ? "episode-rail-item episode-selected" : "episode-rail-item"} onClick={() => { if (activeEpisodeId !== episode.id && dirty && !window.confirm("当前剧本还有未保存修改，切换后将保留在草稿中。确定继续吗？")) return; setActiveEpisode(episode.id); setRevisionDraft(null); }}><span>EP {String(episode.number).padStart(2, "0")}</span><b>{episode.title}</b><small>{episode.script ? `${episode.script.length} 字` : "剧本生成中"}</small></button>)}</aside>
      {activeEpisode ? <div className="script-editor-card"><div className="script-editor-head"><div><span className="episode-num">EP {String(activeEpisode.number).padStart(2, "0")}</span><h3>{episodeMetaDraft.title || activeEpisode.title}</h3><small className={dirty || metaDirty ? "script-dirty" : "script-clean"}>{dirty || metaDirty ? "有未保存修改" : "已保存"}</small></div><div className="script-toolbar-actions"><button className="button button-ghost button-small" onClick={() => void setHistoryOpen((open) => !open)}><HistoryIcon size={13} /> 版本记录</button><button className="button button-outline button-small" onClick={() => onSave(activeEpisode, draft, episodeMetaDraft)} disabled={(!dirty && !metaDirty) || busy === `save-${activeEpisode.id}`}><Save size={14} /> {busy === `save-${activeEpisode.id}` ? "保存中…" : "保存本集"}</button></div></div>{historyOpen && <AssetHistoryPanel assetId={activeEpisode.id} title="剧本版本" onLoad={onLoadRevisions} onRestore={onRestoreRevision} />}<div className="episode-meta-editor"><label>集标题<input value={episodeMetaDraft.title} onChange={(event) => setEpisodeMetaDraft({ ...episodeMetaDraft, title: event.target.value })} /></label><label>开场钩子<textarea value={episodeMetaDraft.hook} onChange={(event) => setEpisodeMetaDraft({ ...episodeMetaDraft, hook: event.target.value })} /></label><label>本集大纲<textarea value={episodeMetaDraft.outline} onChange={(event) => setEpisodeMetaDraft({ ...episodeMetaDraft, outline: event.target.value })} /></label><label>伏笔 / 回收计划<textarea value={episodeMetaDraft.foreshadowing} onChange={(event) => setEpisodeMetaDraft({ ...episodeMetaDraft, foreshadowing: event.target.value })} /></label><label>集尾悬念<textarea value={episodeMetaDraft.cliffhanger} onChange={(event) => setEpisodeMetaDraft({ ...episodeMetaDraft, cliffhanger: event.target.value })} /></label></div><div className="script-beat-row"><div><span>开场钩子</span><p>{episodeMetaDraft.hook || "—"}</p></div><div><span>集尾悬念</span><p>{episodeMetaDraft.cliffhanger || "—"}</p></div></div><textarea className="script-textarea" value={draft} onChange={(e) => { onDraftChange(e.target.value); setRevisionDraft(null); }} placeholder="剧本生成后会显示在这里…" /><div className="script-editor-foot"><span><Pencil size={13} /> {dirty || metaDirty ? "修改尚未写入项目" : "支持直接编辑 · 保存后写入本地数据库"}</span><span>{draft.length} 字符</span></div>
        <div className="revision-panel"><div><b><WandSparkles size={14} /> 只改这一集</b><small>AI 会基于当前编辑区生成候选稿，不会直接覆盖；确认后再保存。</small></div><textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="例如：让开场更有悬念，保留现有结尾，并把女主的决定写得更主动。" maxLength={4000} /><div className="revision-actions"><span>{instruction.length}/4000</span><button className="button button-ghost button-small" onClick={() => void requestRevision()} disabled={revisionBusy || instruction.trim().length < 4 || !draft.trim()}><WandSparkles size={13} /> {revisionBusy ? "正在生成候选稿…" : "生成修改稿"}</button></div>{revisionError && <p className="revision-error">{revisionError}</p>}{revisionDraft && <div className="revision-result"><label>AI 修改稿 · {revisionDraft.notes}</label><textarea value={revisionDraft.script} onChange={(event) => setRevisionDraft({ ...revisionDraft, script: event.target.value })} /><div className="revision-actions"><span>检查候选稿后再采用</span><button className="button button-dark button-small" onClick={() => { onDraftChange(revisionDraft.script); setRevisionDraft(null); }}><Check size={13} /> 采用到编辑区</button></div></div>}</div>
      </div> : <div className="empty-panel">剧本生成中，完成后即可编辑。</div>}
    </div>
  </div>;
}

type EditableCharacter = Pick<CharacterRecord, "name" | "role" | "age" | "description" | "personality" | "motivation" | "visualDescription" | "turnaroundPrompt" | "voice" | "palette" | "costume" | "negativePrompt">;
const characterEditFields: Array<{ key: keyof EditableCharacter; label: string; multiline?: boolean }> = [
  { key: "name", label: "人物名称" }, { key: "role", label: "剧情身份" }, { key: "age", label: "年龄" }, { key: "description", label: "人物简介", multiline: true },
  { key: "personality", label: "性格关键词", multiline: true }, { key: "motivation", label: "人物动机", multiline: true }, { key: "visualDescription", label: "稳定外观合同", multiline: true },
  { key: "costume", label: "服装设定", multiline: true }, { key: "palette", label: "主辅色" }, { key: "voice", label: "声音设定" },
  { key: "turnaroundPrompt", label: "角色设定图提示词", multiline: true }, { key: "negativePrompt", label: "排除项", multiline: true },
];
function characterDraft(character: CharacterRecord): EditableCharacter {
  return Object.fromEntries(characterEditFields.map(({ key }) => [key, character[key]])) as EditableCharacter;
}

function CharactersWorkspace({ bundle, onGenerate, onSave, onRevise, onLoadRevisions, onRestoreRevision, busy, taskActive, imageConnected, onConfigure }: { bundle: ProjectBundle; onGenerate: (kind: "character" | "shot", id: string) => void; onSave: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>; onRevise: (id: string, instruction: string, currentCharacter: Partial<CharacterRecord>) => Promise<{ character: Partial<CharacterRecord>; notes: string }>; onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>; onRestoreRevision: (id: string) => Promise<void>; busy: string; taskActive: boolean; imageConnected: boolean; onConfigure: () => void }) {
  const [group, setGroup] = useState<"all" | "lead" | "supporting">("all");
  const leadCharacters = bundle.characters.filter((character) => /主角|主人公|女主|男主|protagonist|\blead\b/i.test(character.role));
  const supportingCharacters = bundle.characters.filter((character) => !leadCharacters.includes(character));
  const visibleCharacters = group === "lead" ? leadCharacters : group === "supporting" ? supportingCharacters : bundle.characters;
  return <div className="characters-workspace"><div className="section-heading"><div><div className="eyebrow">CHARACTER BIBLE</div><h2>人物角色</h2><p>按主角与配角浏览；每位角色可单独修改并生成三视图。</p></div><span className="small-chip"><Palette size={13} /> {bundle.characters.length} 位角色</span></div>
    <div className="character-groups" role="tablist" aria-label="人物分类"><button role="tab" aria-selected={group === "all"} className={group === "all" ? "is-active" : ""} onClick={() => setGroup("all")}>全部 <span>{bundle.characters.length}</span></button><button role="tab" aria-selected={group === "lead"} className={group === "lead" ? "is-active" : ""} onClick={() => setGroup("lead")}>主角 <span>{leadCharacters.length}</span></button><button role="tab" aria-selected={group === "supporting"} className={group === "supporting" ? "is-active" : ""} onClick={() => setGroup("supporting")}>配角 / 其他 <span>{supportingCharacters.length}</span></button></div>
    {!imageConnected && bundle.characters.length > 0 && <div className="inline-notice"><ImagePlus size={15} /><span>已显示文字版人物视觉设定。连接图片模型后，可一键生成三视图角色参考图。</span><button onClick={onConfigure}>配置图像模型 <ArrowRight size={13} /></button></div>}
    {bundle.characters.length ? visibleCharacters.length ? <div className="character-grid">{visibleCharacters.map((character) => <CharacterAssetCard key={character.id} character={character} index={bundle.characters.indexOf(character)} onGenerate={onGenerate} onSave={onSave} onRevise={onRevise} onLoadRevisions={onLoadRevisions} onRestoreRevision={onRestoreRevision} busy={busy} taskActive={taskActive} imageConnected={imageConnected} />)}</div> : <div className="empty-panel"><Palette size={20} />还没有识别到主角角色；可在全部角色中编辑“剧情身份”并标注主角。</div> : <div className="empty-panel"><Palette size={23} />故事架构师完成后，人物设定会展示在这里。</div>}
  </div>;
}

function CharacterAssetCard({ character, index, onGenerate, onSave, onRevise, onLoadRevisions, onRestoreRevision, busy, taskActive, imageConnected }: { character: CharacterRecord; index: number; onGenerate: (kind: "character" | "shot", id: string) => void; onSave: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>; onRevise: (id: string, instruction: string, currentCharacter: Partial<CharacterRecord>) => Promise<{ character: Partial<CharacterRecord>; notes: string }>; onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>; onRestoreRevision: (id: string) => Promise<void>; busy: string; taskActive: boolean; imageConnected: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditableCharacter>(() => characterDraft(character));
  const [instruction, setInstruction] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [revisionError, setRevisionError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  function beginEdit() { setDraft(characterDraft(character)); setInstruction(""); setRevisionNotes(""); setRevisionError(""); setSaveError(""); setEditing(true); }
  async function persistDraft() {
    setSaveError("");
    if (await onSave(character.id, draft)) setEditing(false);
    else setSaveError("保存失败，请查看页面提示后重试。");
  }
  async function requestRevision() {
    if (instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true); setRevisionError("");
    try { const result = await onRevise(character.id, instruction.trim(), draft); setDraft((current) => ({ ...current, ...result.character })); setRevisionNotes(result.notes); }
    catch (error) { setRevisionError(error instanceof Error ? error.message : "生成人物修改稿失败。"); }
    finally { setRevisionBusy(false); }
  }
  return <article className="character-card"><div className={`character-visual character-visual-${index % 4}`}>{character.imagePath ? <Image fill sizes="(max-width: 480px) 100vw, (max-width: 1100px) 45vw, 27vw" unoptimized src={mediaUrl(character.imagePath)} alt={`${character.name} 三视图角色设定`} /> : <div className="character-not-generated"><Palette size={24} /><b>尚未生成角色图</b><span>当前为模型输出的人物视觉设定文字</span></div>}</div><div className="character-card-body">
    {editing ? <><div className="asset-editor-head"><div><span>人物设定编辑</span><small>更改只影响此角色。保存后原有图片仍保留。</small></div><button className="button button-ghost button-small" onClick={() => setEditing(false)}>取消</button></div><div className="asset-edit-grid">{characterEditFields.map(({ key, label, multiline }) => <label key={key} className={`asset-edit-field ${multiline ? "asset-edit-wide" : ""}`}><span>{label}</span>{multiline ? <textarea value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} /> : <input value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />}</label>)}</div><div className="asset-revise-box"><label>AI 局部修订</label><textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="例如：让她更有防备心，但保留医女身份和现有外观。" maxLength={4000} /><div className="revision-actions"><span>{revisionNotes || revisionError || "生成的建议只填入本表单，不会自动保存。"}</span><button className="button button-ghost button-small" onClick={() => void requestRevision()} disabled={revisionBusy || instruction.trim().length < 4}><WandSparkles size={13} /> {revisionBusy ? "修订中…" : "生成建议"}</button></div></div>{saveError && <p className="revision-error">{saveError}</p>}<div className="asset-edit-actions"><button className="button button-dark button-small" onClick={() => void persistDraft()} disabled={busy === `save-character-${character.id}`}><Save size={13} /> {busy === `save-character-${character.id}` ? "保存中…" : "保存人物设定"}</button></div></> : <><div className="character-title-row"><div><div className="character-type">{character.role}</div><h3>{character.name}</h3></div><span className="character-age">{character.age || "—"}</span></div><p className="character-description">{character.description}</p><div className="character-info"><div><span>性格关键词</span><p>{character.personality}</p></div><div><span>人物动机</span><p>{character.motivation}</p></div><div><span>外观合同</span><p>{character.visualDescription}</p></div><div><span>服装 / 配色</span><p>{character.costume} · {character.palette}</p></div><div><span>声音设定</span><p>{character.voice}</p></div></div><div className="character-card-foot"><button className="text-action" onClick={beginEdit}><Pencil size={14} /> 编辑 / AI 修订</button><button className="text-action" onClick={() => setHistoryOpen((open) => !open)}><HistoryIcon size={14} /> 版本记录</button><button className="text-action" onClick={() => onGenerate("character", character.id)} disabled={!imageConnected || taskActive || busy === `character-${character.id}`}><ImagePlus size={14} /> {busy === `character-${character.id}` ? "生成中…" : character.imagePath ? "重做角色图" : "生成三视图"}</button></div>{historyOpen && <AssetHistoryPanel assetId={character.id} title="人物版本" onLoad={onLoadRevisions} onRestore={onRestoreRevision} />}</>}
  </div></article>;
}

type EditableShot = Pick<ShotRecord, "sceneTitle" | "description" | "action" | "composition" | "camera" | "dialogue" | "sound" | "imagePrompt" | "videoPrompt" | "duration">;
const shotEditFields: Array<{ key: Exclude<keyof EditableShot, "duration">; label: string }> = [
  { key: "sceneTitle", label: "场景标题" }, { key: "description", label: "场景说明" }, { key: "action", label: "画面动作" }, { key: "composition", label: "构图" },
  { key: "camera", label: "机位 / 运镜" }, { key: "dialogue", label: "对白" }, { key: "sound", label: "声音设计" }, { key: "imagePrompt", label: "图像提示词" }, { key: "videoPrompt", label: "视频提示词" },
];
function shotDraft(shot: ShotRecord): EditableShot {
  return Object.fromEntries([...shotEditFields.map(({ key }) => [key, shot[key]]), ["duration", shot.duration]]) as EditableShot;
}

function StoryboardWorkspace({ bundle, onGenerateImage, onSave, onRevise, onLoadRevisions, onRestoreRevision, busy, taskActive, imageConnected, onConfigure }: { bundle: ProjectBundle; onGenerateImage: (kind: "character" | "shot", id: string) => void; onSave: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>; onRevise: (id: string, instruction: string, currentShot: Partial<ShotRecord>) => Promise<{ shot: Partial<ShotRecord>; notes: string }>; onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>; onRestoreRevision: (id: string) => Promise<void>; busy: string; taskActive: boolean; imageConnected: boolean; onConfigure: () => void }) {
  const episodes = bundle.episodes;
  const grouped = episodes.map((episode) => ({ episode, shots: bundle.shots.filter((shot) => shot.episodeId === episode.id) }));
  return <div className="storyboard-workspace"><div className="section-heading"><div><div className="eyebrow">IMAGE ASSETS</div><h2>图片分镜与关键帧</h2><p>逐镜头编辑画面描述、生成关键帧并管理版本；视频生成在「视频成片」中单独配置。</p></div><span className="small-chip"><Clapperboard size={13} /> {bundle.shots.length} 个镜头</span></div>
    {!imageConnected && <div className="inline-notice"><ImagePlus size={15} /><span>当前显示的是文本分镜设计，并非已生成画面。连接图片服务后可按镜头生成关键帧。</span><button onClick={onConfigure}>配置图像模型 <ArrowRight size={13} /></button></div>}
    {grouped.map(({ episode, shots }) => <section className="shot-episode" key={episode.id}><div className="shot-episode-head"><span className="episode-num">EP {String(episode.number).padStart(2, "0")}</span><h3>{episode.title}</h3><span>{shots.length} 个镜头 · {shots.reduce((total, shot) => total + shot.duration, 0)} 秒</span><div className="shot-episode-line" /></div>{shots.length ? <div className="shot-grid">{shots.map((shot) => <ShotAssetCard key={shot.id} shot={shot} onGenerateImage={onGenerateImage} onSave={onSave} onRevise={onRevise} onLoadRevisions={onLoadRevisions} onRestoreRevision={onRestoreRevision} busy={busy} taskActive={taskActive} imageConnected={imageConnected} />)}</div> : <div className="empty-inline">该集尚未拆解镜头。</div>}</section>)}
    {!bundle.shots.length && <div className="empty-panel"><Clapperboard size={22} />分镜导演完成后，镜头卡片会出现在这里。</div>}
  </div>;
}

function ShotAssetCard({ shot, onGenerateImage, onSave, onRevise, onLoadRevisions, onRestoreRevision, busy, taskActive, imageConnected }: { shot: ShotRecord; onGenerateImage: (kind: "character" | "shot", id: string) => void; onSave: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>; onRevise: (id: string, instruction: string, currentShot: Partial<ShotRecord>) => Promise<{ shot: Partial<ShotRecord>; notes: string }>; onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>; onRestoreRevision: (id: string) => Promise<void>; busy: string; taskActive: boolean; imageConnected: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditableShot>(() => shotDraft(shot));
  const [instruction, setInstruction] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [revisionError, setRevisionError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  function beginEdit() {
    setDraft(shotDraft(shot)); setInstruction(""); setRevisionNotes(""); setRevisionError(""); setSaveError(""); setEditing(true);
  }
  async function persistDraft() {
    setSaveError("");
    if (await onSave(shot.id, { ...draft, videoPrompt: shot.videoPrompt })) setEditing(false);
    else setSaveError("保存失败，请查看页面提示后重试。");
  }
  async function requestRevision() {
    if (instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true); setRevisionError("");
    try {
      const imageDraft = Object.fromEntries(Object.entries(draft).filter(([key]) => key !== "videoPrompt")) as Partial<EditableShot>;
      const result = await onRevise(shot.id, instruction.trim(), imageDraft);
      const imageRevision = Object.fromEntries(Object.entries(result.shot).filter(([key]) => key !== "videoPrompt")) as Partial<EditableShot>;
      setDraft((current) => ({ ...current, ...imageRevision, videoPrompt: shot.videoPrompt })); setRevisionNotes(result.notes);
    } catch (error) { setRevisionError(error instanceof Error ? error.message : "生成分镜修改稿失败。"); }
    finally { setRevisionBusy(false); }
  }

  return <article className="shot-card">
    <div className="shot-frame">
      {shot.imagePath ? <Image fill sizes="(max-width: 480px) 100vw, (max-width: 780px) 48vw, 29vw" unoptimized src={mediaUrl(shot.imagePath)} alt={shot.sceneTitle} /> : <div className={`shot-placeholder shot-placeholder-${shot.number % 4}`}><div className="shot-crosshair" /><span>SHOT {String(shot.number).padStart(2, "0")}</span><b>{shot.sceneTitle}</b><small>{shot.duration}s</small></div>}
      <div className="shot-frame-tag">{shot.imagePath ? "KEYFRAME" : "TEXT PLAN"}</div>
    </div>
    <div className="shot-card-content">
      {editing ? <>
        <div className="asset-editor-head"><div><span>镜头 {String(shot.number).padStart(2, "0")} · 图片分镜</span><small>此处调整画面描述与图像提示词；视频提示词在视频成片模块编辑。</small></div><button className="button button-ghost button-small" onClick={() => setEditing(false)}>取消</button></div>
        <label className="asset-edit-field">镜头时长（2–15 秒）<input type="number" min={2} max={15} value={draft.duration} onChange={(event) => setDraft({ ...draft, duration: Math.max(2, Math.min(15, Number(event.target.value) || 2)) })} /></label>
        <div className="asset-edit-grid">{shotEditFields.filter(({ key }) => key !== "videoPrompt").map(({ key, label }) => <label key={key} className="asset-edit-field asset-edit-wide"><span>{label}</span><textarea value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} /></label>)}</div>
        <div className="asset-revise-box"><label>AI 局部修订</label><textarea value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder="例如：镜头更紧张，保持同一场景和人物造型，改成一个可连续生成的推镜动作。" maxLength={4000} /><div className="revision-actions"><span>{revisionNotes || revisionError || "候选建议不会自动覆盖或保存。"}</span><button className="button button-ghost button-small" onClick={() => void requestRevision()} disabled={revisionBusy || instruction.trim().length < 4}><WandSparkles size={13} /> {revisionBusy ? "修订中…" : "生成建议"}</button></div></div>
        {saveError && <p className="revision-error">{saveError}</p>}
        <div className="asset-edit-actions"><button className="button button-dark button-small" onClick={() => void persistDraft()} disabled={busy === `save-shot-${shot.id}`}><Save size={13} /> {busy === `save-shot-${shot.id}` ? "保存中…" : "保存此镜头"}</button></div>
      </> : <>
        <div className="shot-card-top"><span>镜头 {String(shot.number).padStart(2, "0")}</span><span>{shot.duration} 秒</span></div>
        <h4>{shot.sceneTitle}</h4><p>{shot.action}</p>
        <div className="shot-detail"><span>机位</span>{shot.camera}</div>
        <div className="shot-prompt"><span>图像提示词</span><p>{shot.imagePrompt}</p></div>
        <div className="shot-actions"><button className="text-action" onClick={beginEdit}><Pencil size={13} /> 编辑 / AI 修订</button><button className="text-action" onClick={() => setHistoryOpen((open) => !open)}><HistoryIcon size={13} /> 版本记录</button><button className="text-action" onClick={() => onGenerateImage("shot", shot.id)} disabled={!imageConnected || taskActive || busy === `shot-${shot.id}`}><ImagePlus size={13} /> {busy === `shot-${shot.id}` ? "生成中…" : shot.imagePath ? "重做关键帧" : "生成关键帧"}</button></div>
        {historyOpen && <AssetHistoryPanel assetId={shot.id} title="镜头版本" onLoad={onLoadRevisions} onRestore={onRestoreRevision} />}
      </>}
    </div>
  </article>;
}

function PreviewWorkspace({ bundle, onRender, onCopyPrompt, onSaveShot, busy, taskActive, videoConnected, videoEngines, ffmpegConnected, onConfigure }: { bundle: ProjectBundle; onRender: (provider: "comfyui" | "video-model", shotIds?: string[]) => void; onCopyPrompt: (prompt: string) => void; onSaveShot: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>; busy: string; taskActive: boolean; videoConnected: boolean; videoEngines: VideoEngines; ffmpegConnected: boolean; onConfigure: () => void }) {
  const [selectedShotId, setSelectedShotId] = useState("");
  const [selectedEngine, setSelectedEngine] = useState<"comfyui" | "video-model" | null>(null);
  const [videoPromptDrafts, setVideoPromptDrafts] = useState<Record<string, string>>({});
  const [promptSaveBusy, setPromptSaveBusy] = useState(false);
  const withVideo = bundle.shots.filter((shot) => shot.videoPath);
  const selectedShot = bundle.shots.find((shot) => shot.id === selectedShotId) ?? bundle.shots[0];
  const selected = Math.max(0, bundle.shots.findIndex((shot) => shot.id === selectedShot?.id));
  const videoPromptDraft = selectedShot ? videoPromptDrafts[selectedShot.id] ?? selectedShot.videoPrompt : "";
  const totalDuration = bundle.shots.reduce((sum, shot) => sum + shot.duration, 0);
  const selectedEngineAvailable = selectedEngine === "comfyui" ? videoEngines.comfyui : selectedEngine === "video-model" ? videoEngines.model : false;
  const renderEngine = selectedEngine && selectedEngineAvailable ? selectedEngine : videoEngines.comfyui ? "comfyui" : "video-model";
  const renderEngineAvailable = renderEngine === "comfyui" ? videoEngines.comfyui : videoEngines.model;
  const renderEngineLabel = renderEngine === "comfyui" ? "ComfyUI" : "直连视频模型";
  async function saveVideoPrompt() {
    if (!selectedShot || promptSaveBusy) return;
    setPromptSaveBusy(true);
    try { await onSaveShot(selectedShot.id, { videoPrompt: videoPromptDraft }); }
    finally { setPromptSaveBusy(false); }
  }
  return <div className="preview-workspace"><div className="section-heading"><div><div className="eyebrow">ANIMATIC & RENDER</div><h2>短剧预览</h2><p>先用关键帧检查节奏与连续性，接入视频工作流后再生成真实动态镜头。</p></div><div className="heading-actions">{bundle.finalVideoPath && <a className="button button-ghost" href={mediaUrl(bundle.finalVideoPath)} download><Download size={15} /> 下载 MP4</a>}{videoConnected ? <><label className="render-engine-picker"><span>渲染引擎</span><select aria-label="选择视频渲染引擎" value={renderEngine} onChange={(event) => setSelectedEngine(event.target.value as "comfyui" | "video-model")}><option value="comfyui" disabled={!videoEngines.comfyui}>ComfyUI{videoEngines.comfyui ? " · 已配置" : " · 未配置"}</option><option value="video-model" disabled={!videoEngines.model}>视频模型{videoEngines.model ? " · 已配置" : " · 未配置"}</option></select></label><button className="button button-accent" onClick={() => onRender(renderEngine)} disabled={!renderEngineAvailable || !bundle.shots.length || taskActive || busy === "render"}><Film size={16} /> {busy === "render" ? "提交中…" : `生成全部镜头 · ${renderEngineLabel}`}</button></> : <button className="button button-dark" onClick={onConfigure}><Settings2 size={15} /> 配置视频渲染</button>}</div></div>
    {bundle.shots.length ? <div className="preview-layout"><div className="preview-player-shell"><div className="preview-stage">{bundle.finalVideoPath ? <video className="preview-media" src={mediaUrl(bundle.finalVideoPath)} controls playsInline /> : selectedShot?.videoPath ? <video className="preview-media" key={selectedShot.id} src={mediaUrl(selectedShot.videoPath)} controls autoPlay playsInline /> : selectedShot?.imagePath ? <Image className="preview-media" fill sizes="(max-width: 780px) 100vw, 68vw" unoptimized src={mediaUrl(selectedShot.imagePath)} alt={selectedShot.sceneTitle} /> : <div className="preview-empty-visual"><div className="preview-vignette" /><div className="preview-play-mark"><Play size={23} fill="currentColor" /></div><span>STORYBOARD PREVIEW</span><b>{selectedShot?.sceneTitle}</b><small>未生成动态视频 · 当前为文字分镜预览</small></div>}<div className="preview-topline"><span><span className="record-dot" /> {bundle.finalVideoPath ? "FINAL CUT" : withVideo.length ? "AI VIDEO" : "PREVIS / STORYBOARD"}</span><span>{bundle.aspectRatio}</span></div></div><div className="preview-player-meta"><div><b>{bundle.finalVideoPath ? `${bundle.title} · 成片` : selectedShot?.sceneTitle || bundle.title}</b><span>{bundle.finalVideoPath ? "逐镜头视频已合成为 MP4" : selectedShot?.action || "镜头预览"}</span></div><div className="preview-player-actions">{selectedShot?.videoPath && <a className="button button-ghost button-small" href={mediaUrl(selectedShot.videoPath)} download><Download size={13} /> 保存当前片段</a>}{!bundle.finalVideoPath && selectedShot && videoConnected && <button className="button button-accent button-small" onClick={() => onRender(renderEngine, [selectedShot.id])} disabled={!renderEngineAvailable || taskActive || busy === "render"}><Film size={13} />生成当前镜头</button>}<span>{bundle.finalVideoPath ? `${Math.floor(totalDuration / 60)}:${String(totalDuration % 60).padStart(2, "0")}` : `${selectedShot?.duration || 0}s`}</span></div></div></div>
      <aside className="preview-side"><div className="preview-side-head"><div><b>镜头序列</b><span>{withVideo.length} / {bundle.shots.length} 个视频片段</span></div><span><Clock3 size={13} /> {Math.floor(totalDuration / 60)}:{String(totalDuration % 60).padStart(2, "0")}</span></div><div className="preview-shot-list">{bundle.shots.map((shot, index) => <button key={shot.id} className={selected === index ? "preview-shot selected-shot" : "preview-shot"} onClick={() => setSelectedShotId(shot.id)}><div className="preview-thumb">{shot.imagePath ? <Image fill sizes="58px" unoptimized src={mediaUrl(shot.imagePath)} alt="" /> : shot.videoPath ? <video src={mediaUrl(shot.videoPath)} muted /> : <span>{String(shot.number).padStart(2, "0")}</span>}</div><div><span>EP {String(bundle.episodes.find((episode) => episode.id === shot.episodeId)?.number ?? 1).padStart(2, "0")} · SHOT {String(shot.number).padStart(2, "0")}</span><b>{shot.sceneTitle}</b><small>{shot.duration}s · {shot.videoPath ? "视频已就绪" : shot.imagePath ? "关键帧已就绪" : "等待生成"}</small></div><Play size={13} /></button>)}</div><div className="preview-note"><Sparkles size={14} /><p>{videoConnected ? `已连接视频引擎。当前选择 ${renderEngineLabel}，启动后会按镜头逐条提交生成任务。` : "要生成真实动态镜头，请先配置 ComfyUI 工作流或视频模型服务；当前预览不会伪装成最终视频。"}</p></div></aside></div> : <div className="empty-panel"><Play size={22} />镜头序列生成后可以在这里检查节奏、字幕信息和视频片段。</div>}
    {selectedShot && <details className="video-prompt-editor"><summary><span><Film size={14} />当前镜头的视频提示词</span><small>只影响视频模型 / ComfyUI 生成</small><ChevronRight size={14} /></summary><textarea value={videoPromptDraft} onChange={(event) => selectedShot && setVideoPromptDrafts((current) => ({ ...current, [selectedShot.id]: event.target.value }))} aria-label="当前镜头的视频提示词" placeholder="描述镜头运动、节奏、角色动作与环境变化" /><div className="video-prompt-actions"><button className="text-action" onClick={() => onCopyPrompt(videoPromptDraft)} disabled={!videoPromptDraft.trim()}><Copy size={13} /> 复制提示词</button><button className="button button-dark button-small" onClick={() => void saveVideoPrompt()} disabled={promptSaveBusy || videoPromptDraft === selectedShot.videoPrompt}>{promptSaveBusy ? "保存中…" : "保存视频提示词"}</button></div></details>}
    {videoConnected && !ffmpegConnected && <div className="inline-notice"><Film size={14} /> {renderEngineLabel} 可以生成逐镜头视频；如需自动合成为单个 MP4，请安装 FFmpeg 并配置 FFMPEG_PATH。</div>}
    <div className="preview-disclaimer"><AlertCircle size={14} /> {withVideo.length === bundle.shots.length && bundle.shots.length ? "所有分镜都已生成视频片段，可逐个播放检查。" : "单张关键帧或文字预览不等于 AI 视频；在视频服务完成渲染前，请勿把它当成成片。"}</div>
  </div>;
}
