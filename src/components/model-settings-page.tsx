"use client";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock3,
  Cpu,
  Eye,
  EyeOff,
  ImagePlus,
  LoaderCircle,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  ScrollText,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Video,
  X,
} from "lucide-react";
import type {
  ErrorLogRecord,
  ModelAssignments,
  ModelKind,
  ModelProfile,
  ModelVendor,
  VendorModel,
  VendorModelKind,
  VideoModelSettings,
  VideoProviderSettings,
} from "@/lib/types";

type VideoEngines = { comfyui: boolean; model: boolean };
type Providers = {
  text: boolean;
  image: boolean;
  video: boolean;
  ffmpeg: boolean;
  videoEngines: VideoEngines;
};
type Tab = "vendors" | "catalog" | "assignments" | "comfyui" | "logs";
type Role = VendorModelKind;
type IncomingTab = ModelKind | "video" | "vendors" | "catalog" | "assignments" | "comfyui" | "logs";
type SettingsResponse = {
  models: ModelProfile[];
  vendors: ModelVendor[];
  assignments: ModelAssignments;
  video: VideoProviderSettings;
  videoModel: VideoModelSettings;
};
type VendorDraft = Omit<ModelVendor, "hasApiKey" | "active" | "lastTestedAt"> & {
  apiKey: string;
  hasApiKey: boolean;
};

const roles: Array<{ id: Role; label: string; icon: typeof Cpu; help: string }> = [
  { id: "text", label: "文本 / 剧本", icon: Cpu, help: "创作、剧本、分镜规划与审稿" },
  { id: "image", label: "图片生成", icon: ImagePlus, help: "角色设定图与分镜关键帧" },
  { id: "video", label: "视频生成", icon: Video, help: "逐镜头视频与成片合成" },
];

const blankVideo = (): VideoProviderSettings => ({
  baseUrl: "http://127.0.0.1:8188",
  workflowJson: "",
  promptNodeId: "",
  promptField: "text",
  durationNodeId: "",
  durationField: "length",
  imageNodeId: "",
  imageField: "image",
  timeoutSeconds: 900,
});
const blankVideoModel = (): VideoModelSettings => ({
  name: "",
  baseUrl: "",
  model: "",
  vendorId: "",
  modelsPath: "/v1/models",
  availableModels: [],
  submitPath: "/v1/videos",
  statusPath: "/v1/videos/{taskId}",
  authHeader: "Authorization",
  authPrefix: "Bearer ",
  modelField: "model",
  promptField: "prompt",
  durationField: "duration",
  aspectRatioField: "aspect_ratio",
  imageField: "image_url",
  taskIdPath: "id",
  statusField: "status",
  videoUrlPath: "video_url",
  errorPath: "error.message",
  successStatuses: "completed,succeeded,success",
  failureStatuses: "failed,error,cancelled",
  timeoutSeconds: 900,
  hasApiKey: false,
});
const blankAssignments = (): ModelAssignments => ({ text: null, image: null, video: null });
const blankData = (): SettingsResponse => ({
  models: [],
  vendors: [],
  assignments: blankAssignments(),
  video: blankVideo(),
  videoModel: blankVideoModel(),
});
const blankVendor = (): VendorDraft => ({
  id: "",
  name: "",
  baseUrl: "",
  modelsPath: "/v1/models",
  authHeader: "Authorization",
  authPrefix: "Bearer ",
  chatCompletionsPath: "/v1/chat/completions",
  imageGenerationPath: "/v1/images/generations",
  models: [],
  apiKey: "",
  hasApiKey: false,
});

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const result = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(result.error || `设置请求失败 (${response.status})`);
  return result;
}

function resolveInitialTab(initialTab: IncomingTab): Tab {
  if (
    initialTab === "vendors" ||
    initialTab === "catalog" ||
    initialTab === "assignments" ||
    initialTab === "comfyui" ||
    initialTab === "logs"
  )
    return initialTab;
  return initialTab === "video" ? "assignments" : "assignments";
}

function tabFromSearch(search: string): Tab {
  const value = new URLSearchParams(search).get("tab");
  return value === "vendors" ||
    value === "catalog" ||
    value === "assignments" ||
    value === "comfyui" ||
    value === "logs"
    ? value
    : "vendors";
}

function roleFromSearch(search: string, fallback: Role): Role {
  const value = new URLSearchParams(search).get("kind");
  return value === "text" || value === "image" || value === "video" ? value : fallback;
}

function vendorDraftFrom(vendor: ModelVendor): VendorDraft {
  return { ...vendor, apiKey: "", hasApiKey: vendor.hasApiKey };
}

function hostLabel(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

export default function ModelSettingsPage({
  initialTab = "vendors",
  initialRole = "text",
  embedded = false,
  onBack,
}: {
  initialTab?: IncomingTab;
  initialRole?: Role;
  embedded?: boolean;
  onBack?: () => void;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(() => resolveInitialTab(initialTab));
  const [vendorDetailOpen, setVendorDetailOpen] = useState(false);
  const [role, setRole] = useState<Role>(
    initialTab === "image" ? "image" : initialTab === "video" ? "video" : initialRole,
  );
  const [data, setData] = useState<SettingsResponse>(blankData());
  const [catalogDrafts, setCatalogDrafts] = useState<Record<string, VendorModel[]>>({});
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogVendorFilter, setCatalogVendorFilter] = useState("all");
  const [catalogRoleFilter, setCatalogRoleFilter] = useState<Role | "all">("all");
  const [manualVendorId, setManualVendorId] = useState("");
  const [manualModelId, setManualModelId] = useState("");
  const [logs, setLogs] = useState<ErrorLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logQuery, setLogQuery] = useState("");
  const [draft, setDraft] = useState<VendorDraft>(blankVendor());
  const [videoDraft, setVideoDraft] = useState<VideoProviderSettings>(blankVideo());
  const [videoModelDraft, setVideoModelDraft] = useState<VideoModelSettings>(blankVideoModel());
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [providers, setProviders] = useState<Providers>({
    text: false,
    image: false,
    video: false,
    ffmpeg: false,
    videoEngines: { comfyui: false, model: false },
  });

  async function refreshProviders() {
    const health = await request<{ providers: Providers }>("/api/health");
    setProviders(health.providers);
  }

  async function refreshErrorLogs() {
    setLogsLoading(true);
    try {
      const result = await request<{ logs: ErrorLogRecord[] }>("/api/errors");
      setLogs(result.logs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取错误日志失败");
    } finally {
      setLogsLoading(false);
    }
  }

  async function clearErrorHistory() {
    if (!logs.length || !window.confirm("清空所有错误日志？此操作无法撤销。")) return;
    setLogsLoading(true);
    setError("");
    setMessage("");
    try {
      await request<{ ok: boolean }>("/api/errors", { method: "DELETE" });
      setLogs([]);
      setMessage("错误日志已清空。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "清空错误日志失败");
    } finally {
      setLogsLoading(false);
    }
  }

  async function loadSettings() {
    const result = await request<SettingsResponse>("/api/settings");
    setData(result);
    setCatalogDrafts((current) =>
      Object.fromEntries(
        result.vendors.map((vendor) => [vendor.id, current[vendor.id] ?? vendor.models]),
      ),
    );
    setVideoDraft(result.video);
    setVideoModelDraft(result.videoModel);
    return result;
  }

  function navigateTab(nextTab: Tab) {
    setTab(nextTab);
    setError("");
    setMessage("");
    if (nextTab === "vendors") setVendorDetailOpen(false);
    if (nextTab === "logs") void refreshErrorLogs();
    if (embedded) return;
    const query = new URLSearchParams({ tab: nextTab });
    if (nextTab === "assignments") query.set("kind", role);
    router.replace(`/settings/models?${query.toString()}`, { scroll: false });
  }

  function navigateRole(nextRole: Role) {
    setRole(nextRole);
    setTab("assignments");
    setError("");
    setMessage("");
    if (embedded) return;
    router.replace(`/settings/models?tab=assignments&kind=${nextRole}`, { scroll: false });
  }

  useEffect(() => {
    function restoreFromHistory() {
      const search = window.location.search;
      const nextTab = tabFromSearch(search);
      setTab(nextTab);
      setRole(roleFromSearch(search, initialRole));
      setVendorDetailOpen(false);
      setError("");
      setMessage("");
      if (nextTab === "logs") void refreshErrorLogs();
    }
    window.addEventListener("popstate", restoreFromHistory);
    return () => window.removeEventListener("popstate", restoreFromHistory);
  }, [initialRole]);

  useEffect(() => {
    void request<SettingsResponse>("/api/settings")
      .then((result) => {
        setData(result);
        setVideoDraft(result.video);
        setVideoModelDraft(result.videoModel);
        setCatalogDrafts((current) =>
          Object.fromEntries(
            result.vendors.map((vendor) => [vendor.id, current[vendor.id] ?? vendor.models]),
          ),
        );
        const requested =
          initialTab === "image" ? "image" : initialTab === "video" ? "video" : "text";
        const assignedId = result.assignments[requested]?.vendorId;
        const first =
          (assignedId && result.vendors.find((item) => item.id === assignedId)) ||
          result.vendors.find(
            (item) => !item.id.startsWith("legacy:") && !item.id.startsWith("environment-"),
          );
        if (first) setDraft(vendorDraftFrom(first));
        void refreshProviders().catch(() => undefined);
        if (
          result.vendors.some(
            (item) => item.id.startsWith("legacy:") || item.id.startsWith("environment-"),
          )
        ) {
          setMessage(
            "已检测到旧模型连接；它们已迁移为厂商记录。请确认厂商地址与模型用途后继续使用。",
          );
        }
        if (initialTab === "logs") void refreshErrorLogs();
        setLoaded(true);
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "无法读取模型中心配置");
        setLoaded(true);
      });
    // Initial destination only; refreshes are explicit after saves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectVendor(vendor: ModelVendor) {
    setDraft(vendorDraftFrom(vendor));
    setError("");
    setMessage("");
    setVendorDetailOpen(true);
    setTab("vendors");
    if (!embedded) router.replace("/settings/models?tab=vendors", { scroll: false });
  }

  function addVendor() {
    setDraft(blankVendor());
    setError("");
    setMessage("");
    setVendorDetailOpen(true);
    setTab("vendors");
    if (!embedded) router.replace("/settings/models?tab=vendors", { scroll: false });
  }

  function hasVendorChanges() {
    if (!draft.id) return Boolean(draft.name || draft.baseUrl || draft.apiKey);
    const saved = data.vendors.find((vendor) => vendor.id === draft.id);
    if (!saved) return true;
    const snapshot = (vendor: VendorDraft | ModelVendor) =>
      JSON.stringify({
        name: vendor.name,
        baseUrl: vendor.baseUrl,
        modelsPath: vendor.modelsPath,
        authHeader: vendor.authHeader,
        authPrefix: vendor.authPrefix,
        chatCompletionsPath: vendor.chatCompletionsPath,
        imageGenerationPath: vendor.imageGenerationPath,
      });
    return Boolean(draft.apiKey) || snapshot(draft) !== snapshot(saved);
  }

  function catalogSnapshot(models: VendorModel[]) {
    return JSON.stringify(
      models
        .map((model) => ({
          id: model.id,
          name: model.name,
          capabilities: [...model.capabilities].sort(),
        }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    );
  }

  function updateCatalogModel(vendorId: string, modelId: string, kind: Role, checked: boolean) {
    setCatalogDrafts((current) => ({
      ...current,
      [vendorId]: (current[vendorId] ?? []).map((model) =>
        model.id === modelId
          ? {
              ...model,
              capabilities: checked
                ? [...new Set([...model.capabilities, kind])]
                : model.capabilities.filter((capability) => capability !== kind),
            }
          : model,
      ),
    }));
  }

  async function syncCatalogs() {
    if (!configuredVendors.length) return;
    setBusy("sync-catalogs");
    setError("");
    setMessage("");
    const results = await Promise.all(
      configuredVendors.map(async (vendor) => {
        try {
          const result = await request<{ models: VendorModel[] }>("/api/settings", {
            method: "POST",
            body: JSON.stringify({ action: "fetch-vendor-models", id: vendor.id }),
          });
          return { vendor, models: result.models, error: "" };
        } catch (e) {
          return {
            vendor,
            models: [] as VendorModel[],
            error: e instanceof Error ? e.message : "读取失败",
          };
        }
      }),
    );
    const successful = results.filter((result) => !result.error);
    if (successful.length) {
      setCatalogDrafts((current) => {
        const next = { ...current };
        for (const result of successful) {
          next[result.vendor.id] = result.models.map((model) => {
            const previous = (current[result.vendor.id] ?? result.vendor.models).find(
              (item) => item.id === model.id,
            );
            return previous ? { ...model, capabilities: previous.capabilities } : model;
          });
        }
        return next;
      });
    }
    const failed = results.filter((result) => result.error);
    if (failed.length) {
      setError(
        `有 ${failed.length} 家厂商同步失败：${failed.map((result) => result.vendor.name).join("、")}。已成功的目录保留在页面中，请检查错误日志或连接设置。`,
      );
      if (successful.length)
        setMessage(
          `已同步 ${successful.length}/${configuredVendors.length} 家厂商；同步结果尚未保存。`,
        );
    } else {
      setMessage(`已同步 ${successful.length} 家厂商的模型目录；用途标记已保留，请确认后保存。`);
    }
    setBusy("");
  }

  async function saveCatalogs(goToAssignments = false) {
    setBusy("save-catalogs");
    setError("");
    setMessage("");
    try {
      const catalogs = configuredVendors
        .filter(
          (vendor) =>
            catalogSnapshot(catalogDrafts[vendor.id] ?? vendor.models) !==
            catalogSnapshot(vendor.models),
        )
        .map((vendor) => ({
          vendorId: vendor.id,
          models: catalogDrafts[vendor.id] ?? vendor.models,
        }));
      if (!catalogs.length) {
        if (goToAssignments) navigateTab("assignments");
        else setMessage("模型目录已是最新，无需保存。");
        return;
      }
      const result = await request<{ vendors: ModelVendor[]; assignments: ModelAssignments }>(
        "/api/settings",
        {
          method: "POST",
          body: JSON.stringify({ action: "save-vendor-model-catalogs", catalogs }),
        },
      );
      setData((current) => ({
        ...current,
        vendors: result.vendors,
        assignments: result.assignments,
      }));
      setCatalogDrafts((current) =>
        Object.fromEntries(
          result.vendors.map((vendor) => [vendor.id, current[vendor.id] ?? vendor.models]),
        ),
      );
      const currentVendor = result.vendors.find((vendor) => vendor.id === draft.id);
      if (currentVendor) setDraft(vendorDraftFrom(currentVendor));
      setMessage("模型目录与用途已保存。现在可在模型分配页面直接选择，不需要进入厂商卡片。");
      if (goToAssignments) navigateTab("assignments");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存模型目录失败");
    } finally {
      setBusy("");
    }
  }

  async function addManualModel() {
    const id = manualModelId.trim();
    const vendorId =
      manualVendorId ||
      (catalogVendorFilter !== "all" ? catalogVendorFilter : configuredVendors[0]?.id);
    if (!id || !vendorId || (catalogDrafts[vendorId] ?? []).some((item) => item.id === id)) return;
    setCatalogDrafts((current) => ({
      ...current,
      [vendorId]: [...(current[vendorId] ?? []), { id, name: id, capabilities: [] }],
    }));
    setCatalogVendorFilter(vendorId);
    setManualVendorId(vendorId);
    setManualModelId("");
  }

  async function testVendor() {
    setBusy("test-vendor");
    setError("");
    setMessage("");
    try {
      const result = await request<{ modelCount: number; latencyMs: number }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({
          action: "test-vendor",
          id: draft.id || undefined,
          baseUrl: draft.baseUrl,
          apiKey: draft.apiKey,
          modelsPath: draft.modelsPath,
          authHeader: draft.authHeader,
          authPrefix: draft.authPrefix,
        }),
      });
      setMessage(
        `模型目录可读取 · ${result.modelCount} 个模型 · ${result.latencyMs} ms。此结果只验证列表接口，不代表模型可以生成；请到“模型分配”测试已分配的文本模型。`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "厂商连接失败");
    } finally {
      setBusy("");
    }
  }

  async function saveVendor() {
    setBusy("save-vendor");
    setError("");
    setMessage("");
    try {
      const currentVendor = data.vendors.find((vendor) => vendor.id === draft.id);
      const result = await request<{
        vendor: ModelVendor;
        vendors: ModelVendor[];
        assignments: ModelAssignments;
      }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({
          action: "save-vendor",
          ...draft,
          models: currentVendor?.models ?? draft.models,
        }),
      });
      setData((current) => ({
        ...current,
        vendors: result.vendors,
        assignments: result.assignments,
      }));
      setDraft(vendorDraftFrom(result.vendor));
      await refreshProviders();
      setMessage("厂商连接已保存。模型目录与用途请在独立目录页面维护。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存厂商连接失败");
    } finally {
      setBusy("");
    }
  }

  async function deleteVendor() {
    if (!draft.id || !window.confirm(`删除厂商“${draft.name}”？引用该厂商的模型分配也会清空。`))
      return;
    setBusy("delete-vendor");
    setError("");
    setMessage("");
    try {
      const result = await request<{ vendors: ModelVendor[]; assignments: ModelAssignments }>(
        "/api/settings",
        { method: "POST", body: JSON.stringify({ action: "delete-vendor", id: draft.id }) },
      );
      setData((current) => ({
        ...current,
        vendors: result.vendors,
        assignments: result.assignments,
      }));
      setCatalogDrafts((current) =>
        Object.fromEntries(
          result.vendors.map((vendor) => [vendor.id, current[vendor.id] ?? vendor.models]),
        ),
      );
      setDraft(result.vendors[0] ? vendorDraftFrom(result.vendors[0]) : blankVendor());
      setVendorDetailOpen(false);
      await refreshProviders();
      setMessage("厂商连接已删除。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除厂商失败");
    } finally {
      setBusy("");
    }
  }

  async function assignModel(nextRole: Role, value: string) {
    if (!value) return;
    const [vendorId, ...modelParts] = value.split("::");
    const modelId = modelParts.join("::");
    setBusy(`assign-${nextRole}`);
    setError("");
    setMessage("");
    try {
      const result = await request<{ assignments: ModelAssignments }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "assign-model", kind: nextRole, vendorId, modelId }),
      });
      const latest = await loadSettings();
      setData((current) => ({
        ...current,
        assignments: result.assignments,
        vendors: latest.vendors,
      }));
      setCatalogDrafts((current) =>
        Object.fromEntries(
          latest.vendors.map((vendor) => [vendor.id, current[vendor.id] ?? vendor.models]),
        ),
      );
      await refreshProviders();
      setMessage(
        `${roles.find((item) => item.id === nextRole)?.label}已切换为 ${latest.vendors.find((vendor) => vendor.id === vendorId)?.name ?? "厂商"} · ${modelId}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "模型分配失败");
    } finally {
      setBusy("");
    }
  }

  async function saveVideoAdapter() {
    setBusy("save-video-adapter");
    setError("");
    setMessage("");
    try {
      const result = await request<{ videoModel: VideoModelSettings }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "save-video-model", ...videoModelDraft }),
      });
      setVideoModelDraft(result.videoModel);
      setData((current) => ({ ...current, videoModel: result.videoModel }));
      await refreshProviders();
      setMessage("视频服务级接口映射已保存；同一厂商下的视频模型共用这套映射。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存视频接口映射失败");
    } finally {
      setBusy("");
    }
  }

  async function saveComfy() {
    setBusy("save-comfy");
    setError("");
    setMessage("");
    try {
      const result = await request<{ video: VideoProviderSettings }>("/api/settings", {
        method: "PATCH",
        body: JSON.stringify(videoDraft),
      });
      setVideoDraft(result.video);
      setData((current) => ({ ...current, video: result.video }));
      await refreshProviders();
      setMessage("ComfyUI 工作流已保存。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存 ComfyUI 配置失败");
    } finally {
      setBusy("");
    }
  }

  async function testComfy() {
    setBusy("test-comfy");
    setError("");
    setMessage("");
    try {
      const result = await request<{ message: string }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "test-video", baseUrl: videoDraft.baseUrl }),
      });
      setMessage(result.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ComfyUI 连接测试失败");
    } finally {
      setBusy("");
    }
  }

  async function testAssignedModel() {
    const assignment = data.assignments[role];
    if (!assignment) return;
    setBusy(`test-${role}`);
    setError("");
    setMessage("");
    try {
      const result = await request<{ message?: string; latencyMs?: number }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "test-vendor-model", kind: role, ...assignment }),
      });
      setMessage(
        result.message ||
          `模型连接正常${result.latencyMs ? ` · ${result.latencyMs} ms` : ""}；未提交生成任务。`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "模型测试失败");
    } finally {
      setBusy("");
    }
  }

  const configuredVendors = data.vendors.filter(
    (vendor) => !vendor.id.startsWith("legacy:") && !vendor.id.startsWith("environment-"),
  );
  const catalogRows = configuredVendors.flatMap((vendor) =>
    (catalogDrafts[vendor.id] ?? vendor.models).map((model) => ({ vendor, model })),
  );
  const catalogsDirty = configuredVendors.some(
    (vendor) =>
      catalogSnapshot(catalogDrafts[vendor.id] ?? vendor.models) !== catalogSnapshot(vendor.models),
  );
  const modelCount = catalogRows.length;
  const assignedCount = roles.filter(({ id }) => data.assignments[id]).length;
  const availableCount = (kind: Role) =>
    configuredVendors
      .filter((vendor) => vendor.active)
      .reduce(
        (total, vendor) =>
          total + vendor.models.filter((model) => model.capabilities.includes(kind)).length,
        0,
      );

  const backToStudio = onBack ?? (() => router.push("/"));
  if (!loaded)
    return (
      <main className={`model-settings-page ${embedded ? "model-settings-embedded" : ""}`}>
        <ModelSettingsSidebar
          tab={tab}
          vendorCount={configuredVendors.length}
          modelCount={modelCount}
          onNavigate={navigateTab}
          onBack={backToStudio}
        />
        <section className="model-settings-main">
          <ModelPageHeader onBack={backToStudio} embedded={embedded} />
          <div className="model-page-loading">
            <LoaderCircle className="spin" /> 正在读取模型中心…
          </div>
        </section>
      </main>
    );

  return (
    <main className={`model-settings-page ${embedded ? "model-settings-embedded" : ""}`}>
      <ModelSettingsSidebar
        tab={tab}
        vendorCount={configuredVendors.length}
        modelCount={modelCount}
        onNavigate={navigateTab}
        onBack={backToStudio}
      />
      <section className="model-settings-main">
        <ModelPageHeader onBack={backToStudio} embedded={embedded} />
        <div className="model-page-content">
          <section className="model-page-title-row">
            <div>
              <span className="model-page-kicker">
                <Activity size={14} /> SETTINGS / PROVIDERS
              </span>
              <h1>
                {tab === "vendors"
                  ? vendorDetailOpen
                    ? "厂商连接"
                    : "已接入厂商"
                  : tab === "catalog"
                    ? "模型目录"
                    : tab === "assignments"
                      ? "模型分配"
                      : tab === "logs"
                        ? "错误日志"
                        : "ComfyUI 引擎"}
              </h1>
              <p>
                {tab === "vendors"
                  ? vendorDetailOpen
                    ? "仅管理厂商连接与鉴权；模型目录在独立页面统一维护。"
                    : "查看连接状态并管理 API 地址与密钥。模型目录和用途选择不依附于厂商卡片。"
                  : tab === "catalog"
                    ? "集中管理全部厂商同步来的模型、用途和快速分配，不必逐个打开厂商。"
                    : tab === "assignments"
                      ? "直接从全局模型目录中选择已标记用途的模型。"
                      : tab === "logs"
                        ? "查看模型连接与生成任务的失败记录；密钥等凭据会在保存前隐藏。"
                        : "配置本地 ComfyUI 工作流，与厂商视频模型并行使用。"}
              </p>
            </div>
            <div className="model-page-connection-summary">
              <span className={providers.text ? "connected" : ""}>
                <i />
                文本
              </span>
              <span className={providers.image ? "connected" : ""}>
                <i />
                图像
              </span>
              <span className={providers.video ? "connected" : ""}>
                <i />
                视频
              </span>
            </div>
          </section>
          {error && (
            <div className="settings-alert settings-alert-error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="settings-alert settings-alert-success" role="status">
              <Check size={14} />
              {message}
            </div>
          )}

          {tab === "logs" ? (
            <ErrorLogsPanel
              logs={logs}
              loading={logsLoading}
              query={logQuery}
              onQueryChange={setLogQuery}
              onRefresh={() => void refreshErrorLogs()}
              onClear={() => void clearErrorHistory()}
            />
          ) : tab === "catalog" ? (
            <section className="model-catalog-page">
              <div className="catalog-toolbar">
                <div>
                  <b>全局模型目录</b>
                  <span>
                    {catalogRows.length} 个模型 · {configuredVendors.length} 家厂商 ·{" "}
                    {catalogsDirty ? "有未保存更改" : "目录已保存"}
                  </span>
                </div>
                <div>
                  <Button
                    variant="outline"
                    onClick={() => void syncCatalogs()}
                    disabled={Boolean(busy) || !configuredVendors.length}
                  >
                    <RefreshCw size={14} className={busy === "sync-catalogs" ? "spin" : ""} />
                    {busy === "sync-catalogs" ? "同步中…" : "同步全部厂商"}
                  </Button>
                  <Button
                    variant="default"
                    onClick={() => void saveCatalogs()}
                    disabled={Boolean(busy) || !catalogsDirty}
                  >
                    <Save size={14} />
                    {busy === "save-catalogs" ? "保存中…" : catalogsDirty ? "保存目录" : "已保存"}
                  </Button>
                </div>
              </div>
              <div className="catalog-filter-bar">
                <Label className="catalog-search-control">
                  <Search size={15} />
                  <Input
                    value={catalogQuery}
                    onChange={(event) => setCatalogQuery(event.target.value)}
                    placeholder="搜索模型名称或 ID"
                  />
                  <span>{catalogRows.length} 个</span>
                </Label>
                <Label className="catalog-select">
                  <span>厂商</span>
                  <Select value={catalogVendorFilter} onValueChange={setCatalogVendorFilter}>
                    <SelectTrigger aria-label="按厂商筛选">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部厂商</SelectItem>
                      {configuredVendors.map((vendor) => (
                        <SelectItem key={vendor.id} value={vendor.id}>
                          {vendor.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Label>
                <Label className="catalog-select">
                  <span>用途</span>
                  <Select
                    value={catalogRoleFilter}
                    onValueChange={(value) => setCatalogRoleFilter(value as Role | "all")}
                  >
                    <SelectTrigger aria-label="按用途筛选">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">全部用途</SelectItem>
                      {roles.map(({ id, label }) => (
                        <SelectItem key={id} value={id}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Label>
              </div>
              <Collapsible className="catalog-add-model">
                <CollapsibleTrigger>
                  <Plus size={14} />
                  手动添加模型 ID
                </CollapsibleTrigger>
                <div>
                  <Select
                    value={
                      manualVendorId ||
                      (catalogVendorFilter !== "all" ? catalogVendorFilter : undefined)
                    }
                    onValueChange={setManualVendorId}
                  >
                    <SelectTrigger aria-label="选择所属厂商">
                      <SelectValue placeholder="选择所属厂商" />
                    </SelectTrigger>
                    <SelectContent>
                      {configuredVendors.map((vendor) => (
                        <SelectItem key={vendor.id} value={vendor.id}>
                          {vendor.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={manualModelId}
                    onChange={(event) => setManualModelId(event.target.value)}
                    placeholder="输入厂商提供的准确模型 ID"
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void addManualModel();
                      }
                    }}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void addManualModel()}
                    disabled={!manualModelId.trim() || !configuredVendors.length}
                  >
                    <Plus size={13} />
                    添加模型
                  </Button>
                </div>
              </Collapsible>
              <div className="catalog-model-list">
                {catalogRows.length ? (
                  catalogRows.map(({ vendor, model }) => {
                    const capabilities = model.capabilities;
                    const matchesQuery = `${vendor.name} ${model.name} ${model.id}`
                      .toLowerCase()
                      .includes(catalogQuery.trim().toLowerCase());
                    if (
                      !matchesQuery ||
                      (catalogVendorFilter !== "all" && vendor.id !== catalogVendorFilter) ||
                      (catalogRoleFilter !== "all" && !capabilities.includes(catalogRoleFilter))
                    )
                      return null;
                    return (
                      <article className="catalog-model-row" key={`${vendor.id}:${model.id}`}>
                        <div className="catalog-model-main">
                          <span className="model-dot" />
                          <div>
                            <b>{model.name}</b>
                            <code>{model.id}</code>
                          </div>
                          <span className="catalog-vendor-name">{vendor.name}</span>
                        </div>
                        <div className="catalog-capabilities">
                          {roles.map(({ id, label }) => (
                            <Label key={id}>
                              <Input
                                type="checkbox"
                                checked={capabilities.includes(id)}
                                onChange={(event) =>
                                  updateCatalogModel(vendor.id, model.id, id, event.target.checked)
                                }
                              />
                              {label}
                            </Label>
                          ))}
                        </div>
                        <div className="catalog-quick-assign">
                          {roles
                            .filter(({ id }) => capabilities.includes(id))
                            .map(({ id, label }) => {
                              const active =
                                data.assignments[id]?.vendorId === vendor.id &&
                                data.assignments[id]?.modelId === model.id;
                              return (
                                <Button
                                  unstyled
                                  variant="default"
                                  size="default"
                                  key={id}
                                  className={active ? "catalog-assigned" : ""}
                                  onClick={() => void assignModel(id, `${vendor.id}::${model.id}`)}
                                  disabled={Boolean(busy) || !vendor.active || catalogsDirty}
                                  title={
                                    catalogsDirty ? "先保存目录改动，再分配模型" : `设为${label}`
                                  }
                                >
                                  {active ? <Check size={12} /> : <ChevronRight size={12} />}
                                  {active ? `当前${label}` : `设为${label}`}
                                </Button>
                              );
                            })}
                        </div>
                      </article>
                    );
                  })
                ) : configuredVendors.length ? (
                  <div className="catalog-empty">
                    <Server size={20} />
                    <b>尚未同步任何模型</b>
                    <span>可以一次同步全部已接入厂商，无需逐个打开厂商连接。</span>
                    <Button
                      variant="outline"
                      onClick={() => void syncCatalogs()}
                      disabled={Boolean(busy)}
                    >
                      <RefreshCw size={14} />
                      同步全部厂商
                    </Button>
                  </div>
                ) : null}
              </div>
              {catalogRows.length > 0 &&
                !catalogRows.some(
                  ({ vendor, model }) =>
                    `${vendor.name} ${model.name} ${model.id}`
                      .toLowerCase()
                      .includes(catalogQuery.trim().toLowerCase()) &&
                    (catalogVendorFilter === "all" || vendor.id === catalogVendorFilter) &&
                    (catalogRoleFilter === "all" || model.capabilities.includes(catalogRoleFilter)),
                ) && (
                  <div className="catalog-empty compact">
                    <b>没有符合筛选条件的模型</b>
                    <span>试试更短的名称、其他厂商或不同用途。</span>
                  </div>
                )}
              {catalogsDirty && (
                <div className="catalog-save-footer">
                  <span>
                    <i />
                    目录或用途有更改；保存后才能分配到创作模块。
                  </span>
                  <div>
                    <Button
                      variant="outline"
                      onClick={() => void saveCatalogs(true)}
                      disabled={Boolean(busy)}
                    >
                      <Check size={14} />
                      保存并去分配
                    </Button>
                    <Button
                      variant="default"
                      onClick={() => void saveCatalogs()}
                      disabled={Boolean(busy)}
                    >
                      <Save size={14} />
                      保存目录
                    </Button>
                  </div>
                </div>
              )}
              {!configuredVendors.length && (
                <div className="catalog-empty">
                  <Server size={20} />
                  <b>先接入一家模型厂商</b>
                  <span>配置完成后，所有厂商的模型会集中出现在此处。</span>
                  <Button variant="default" onClick={addVendor}>
                    <Plus size={14} />
                    添加厂商
                  </Button>
                </div>
              )}
            </section>
          ) : tab === "vendors" ? (
            !vendorDetailOpen ? (
              <section className="vendor-overview">
                <div className="vendor-overview-head">
                  <div>
                    <b>厂商连接</b>
                    <span>
                      {configuredVendors.length} 家厂商 · {modelCount} 个目录模型 · {assignedCount}
                      /3 个模块已分配
                    </span>
                  </div>
                  <div>
                    <Button variant="outline" onClick={() => navigateTab("catalog")}>
                      <Cpu size={14} />
                      打开全局模型目录
                    </Button>
                    <Button variant="default" onClick={addVendor}>
                      <Plus size={15} />
                      添加厂商
                    </Button>
                  </div>
                </div>
                {configuredVendors.length ? (
                  <div className="vendor-overview-grid">
                    {configuredVendors.map((vendor) => {
                      const vendorAssignments = roles.filter(
                        ({ id }) => data.assignments[id]?.vendorId === vendor.id,
                      );
                      return (
                        <article className="vendor-overview-card" key={vendor.id}>
                          <div className="vendor-card-head">
                            <div className="model-dot" />
                            <div>
                              <h3>{vendor.name}</h3>
                              <span>{hostLabel(vendor.baseUrl)}</span>
                            </div>
                            <i
                              className={
                                vendor.hasApiKey ? "vendor-status-ready" : "vendor-status-missing"
                              }
                            >
                              {vendor.hasApiKey ? "已连接" : "需检查"}
                            </i>
                          </div>
                          <div className="vendor-card-stats">
                            <span>
                              <b>{vendor.models.length}</b>目录模型
                            </span>
                            {roles.map(({ id, label }) => (
                              <span key={id}>
                                <b>
                                  {
                                    vendor.models.filter((model) => model.capabilities.includes(id))
                                      .length
                                  }
                                </b>
                                {label}
                              </span>
                            ))}
                          </div>
                          <div className="vendor-card-assignments">
                            <b>正在使用</b>
                            {vendorAssignments.length ? (
                              vendorAssignments.map(({ id, label }) => (
                                <span key={id}>
                                  {label} ·{" "}
                                  {vendor.models.find(
                                    (model) => model.id === data.assignments[id]?.modelId,
                                  )?.name ?? data.assignments[id]?.modelId}
                                </span>
                              ))
                            ) : (
                              <span className="vendor-not-assigned">暂未分配给创作模块</span>
                            )}
                          </div>
                          <Button
                            size="default"
                            variant="ghost"
                            className="vendor-card-open"
                            onClick={() => selectVendor(vendor)}
                          >
                            编辑厂商连接 <ChevronRight size={15} />
                          </Button>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="vendor-overview-empty">
                    <div className="vendor-empty-icon">
                      <Server size={22} />
                    </div>
                    <b>还没有接入模型厂商</b>
                    <p>先添加厂商或模型中转站，再读取模型目录并选择用途。</p>
                    <Button variant="default" onClick={addVendor}>
                      <Plus size={15} />
                      添加第一家厂商
                    </Button>
                  </div>
                )}
                <div className="privacy-note">
                  <ShieldCheck size={15} />
                  <span>
                    API Key 由服务端加密保管，不会返回浏览器；每个模型可单独标记适用模块。
                  </span>
                </div>
              </section>
            ) : (
              <div className="vendor-detail-view">
                <div className="vendor-detail-toolbar">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setVendorDetailOpen(false);
                      setError("");
                      setMessage("");
                    }}
                  >
                    <ArrowLeft size={14} />
                    所有厂商
                  </Button>
                  <span>{draft.id ? "编辑已接入厂商" : "新增厂商连接"}</span>
                  {draft.id && (
                    <Button
                      size="default"
                      variant="destructive"
                      className="delete-config"
                      onClick={() => void deleteVendor()}
                      disabled={Boolean(busy)}
                    >
                      <Trash2 size={14} />
                      删除
                    </Button>
                  )}
                </div>
                <div className="model-form vendor-form">
                  <div className="model-form-title">
                    <div>
                      <span>{draft.id ? "VENDOR CONNECTION" : "NEW VENDOR"}</span>
                      <h3>{draft.id ? draft.name : "添加模型厂商 / 中转站"}</h3>
                      <small>
                        {draft.id
                          ? hostLabel(draft.baseUrl)
                          : "填写名称、API 地址和密钥，保存后统一同步模型目录"}
                      </small>
                    </div>
                  </div>
                  <div className="video-settings-grid vendor-primary-grid">
                    <Label className="settings-field">
                      显示名称
                      <Input
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        placeholder="例如：OpenAI / 火山引擎 / 中转站"
                      />
                    </Label>
                    <Label className="settings-field">
                      API 根地址
                      <Input
                        value={draft.baseUrl}
                        onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                        placeholder="https://api.example.com/v1"
                        autoComplete="url"
                      />
                    </Label>
                    <Label className="settings-field">
                      API Key
                      <div className="secret-input">
                        <Input
                          type={showKey ? "text" : "password"}
                          value={draft.apiKey}
                          onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                          placeholder={
                            draft.hasApiKey
                              ? "已加密保存；留空沿用当前 Key"
                              : "填写厂商签发的 API Key"
                          }
                          autoComplete="new-password"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          onClick={() => setShowKey(!showKey)}
                          aria-label={showKey ? "隐藏密钥" : "显示密钥"}
                        >
                          {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                        </Button>
                      </div>
                    </Label>
                  </div>
                  <Collapsible className="video-model-advanced provider-protocol-fields">
                    <CollapsibleTrigger>
                      高级连接选项 <small>仅当厂商不是兼容默认协议时修改</small>
                    </CollapsibleTrigger>
                    <div className="video-settings-grid">
                      <Label className="settings-field">
                        模型目录路径
                        <Input
                          value={draft.modelsPath}
                          onChange={(e) => setDraft({ ...draft, modelsPath: e.target.value })}
                          placeholder="/v1/models"
                        />
                      </Label>
                      <Label className="settings-field">
                        鉴权 Header
                        <Input
                          value={draft.authHeader}
                          onChange={(e) => setDraft({ ...draft, authHeader: e.target.value })}
                          placeholder="Authorization"
                        />
                      </Label>
                      <Label className="settings-field">
                        鉴权前缀
                        <Input
                          value={draft.authPrefix}
                          onChange={(e) => setDraft({ ...draft, authPrefix: e.target.value })}
                          placeholder="Bearer "
                        />
                      </Label>
                      <Label className="settings-field">
                        文本对话接口
                        <Input
                          value={draft.chatCompletionsPath}
                          onChange={(e) =>
                            setDraft({ ...draft, chatCompletionsPath: e.target.value })
                          }
                          placeholder="/chat/completions"
                        />
                      </Label>
                      <Label className="settings-field">
                        图片生成接口
                        <Input
                          value={draft.imageGenerationPath}
                          onChange={(e) =>
                            setDraft({ ...draft, imageGenerationPath: e.target.value })
                          }
                          placeholder="/images/generations"
                        />
                      </Label>
                    </div>
                  </Collapsible>
                  <div className="video-settings-actions vendor-verify-actions">
                    <Button
                      variant="outline"
                      onClick={() => void testVendor()}
                      disabled={Boolean(busy) || !draft.baseUrl}
                    >
                      <PlugZap size={15} />
                      {busy === "test-vendor" ? "验证中…" : "验证 API / Key"}
                    </Button>
                    <span>连接测试仅读取模型目录，不会提交生成任务。</span>
                  </div>
                  <div className="privacy-note">
                    <ShieldCheck size={15} />
                    <span>连接保存在服务端的本地加密配置中；请只接入可信厂商。</span>
                  </div>
                </div>
                <div className="vendor-save-bar">
                  <span className={hasVendorChanges() ? "vendor-unsaved" : "vendor-saved"}>
                    <i />
                    {hasVendorChanges() ? "有尚未保存的连接修改" : "连接设置已保存"}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => void saveVendor()}
                    disabled={Boolean(busy) || !hasVendorChanges() || !draft.name || !draft.baseUrl}
                  >
                    <Save size={14} />
                    {busy === "save-vendor" ? "保存中…" : "保存连接"}
                  </Button>
                  <Button variant="ghost" onClick={() => navigateTab("catalog")}>
                    <Server size={14} />
                    前往模型目录
                  </Button>
                </div>
              </div>
            )
          ) : tab === "assignments" ? (
            <div className="video-settings-body assignments-body">
              <div className="video-provider-intro">
                <div className="video-provider-icon">
                  <Cpu size={20} />
                </div>
                <div>
                  <b>给每个创作模块选择模型</b>
                  <p>每个模块从已配置厂商的模型目录选择；更换分配不会重复填写厂商 API / Key。</p>
                </div>
              </div>
              <nav className="video-engine-tabs assignment-tabs" aria-label="模型用途">
                {roles.map(({ id, label, icon: Icon }) => (
                  <Button
                    unstyled
                    variant="default"
                    size="default"
                    className={role === id ? "video-engine-tab selected" : "video-engine-tab"}
                    key={id}
                    onClick={() => navigateRole(id)}
                  >
                    <Icon size={14} />
                    {label}
                    <small>{availableCount(id)}</small>
                  </Button>
                ))}
              </nav>
              {roles
                .filter(({ id }) => id === role)
                .map(({ id, label, help, icon: Icon }) => {
                  const assignment = data.assignments[id];
                  const vendor =
                    assignment && data.vendors.find((item) => item.id === assignment.vendorId);
                  const selectedValue = assignment
                    ? `${assignment.vendorId}::${assignment.modelId}`
                    : "";
                  const choices = data.vendors
                    .filter(
                      (item) =>
                        item.active &&
                        !item.id.startsWith("legacy:") &&
                        !item.id.startsWith("environment-"),
                    )
                    .flatMap((item) =>
                      item.models
                        .filter((model) => model.capabilities.includes(id))
                        .map((model) => ({ vendor: item, model })),
                    );
                  return (
                    <section
                      className={
                        role === id ? "assignment-card assignment-card-selected" : "assignment-card"
                      }
                      key={id}
                    >
                      <div className="assignment-card-icon">
                        <Icon size={17} />
                      </div>
                      <div className="assignment-card-main">
                        <div className="assignment-card-title">
                          <b>{label}</b>
                          <span>{assignment ? "已分配" : "待配置"}</span>
                        </div>
                        <p>{help}</p>
                        <div className="assignment-fields">
                          <Label className="settings-field">
                            厂商 · 模型
                            <Select
                              value={selectedValue || undefined}
                              onValueChange={(value) => void assignModel(id, value)}
                              disabled={!choices.length || Boolean(busy)}
                            >
                              <SelectTrigger aria-label={`${label}厂商模型`}>
                                <SelectValue placeholder="请选择已接入的厂商模型" />
                              </SelectTrigger>
                              <SelectContent>
                                {choices.map(({ vendor: optionVendor, model: optionModel }) => (
                                  <SelectItem
                                    key={`${optionVendor.id}:${optionModel.id}`}
                                    value={`${optionVendor.id}::${optionModel.id}`}
                                  >
                                    {optionVendor.name} · {optionModel.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Label>
                          <span className="assignment-current">
                            {vendor && assignment
                              ? `当前：${vendor.name} / ${assignment.modelId}`
                              : "尚未选择模型"}
                          </span>
                        </div>
                        {!choices.length && (
                          <div className="assignment-no-models">
                            <b>还没有可分配的{label}模型</b>
                            <span>
                              在全局模型目录中同步模型并标记用途，保存后即可在此直接选择。
                            </span>
                            <Button
                              variant="link"
                              className="text-action"
                              onClick={() => navigateTab("catalog")}
                            >
                              <Cpu size={13} />
                              打开模型目录 <ChevronRight size={13} />
                            </Button>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              {role !== "video" && data.assignments[role] && (
                <div className="video-settings-actions">
                  <span>
                    {role === "text"
                      ? "会实际调用文本模型生成短回复；通过后才代表当前模型可用于创作。"
                      : "仅验证厂商鉴权与模型目录，不提交图片生成任务。"}
                  </span>
                  <Button
                    variant="outline"
                    onClick={() => void testAssignedModel()}
                    disabled={Boolean(busy)}
                  >
                    <PlugZap size={15} />
                    {busy === `test-${role}`
                      ? "测试中…"
                      : role === "text"
                        ? "测试文本生成"
                        : "测试图片服务"}
                  </Button>
                </div>
              )}
              {role === "video" && data.assignments.video && (
                <div className="video-settings-actions">
                  <span>只核对厂商凭据与接口映射，不会提交计费任务。</span>
                  <Button
                    variant="outline"
                    onClick={() => void testAssignedModel()}
                    disabled={Boolean(busy)}
                  >
                    <PlugZap size={15} />
                    {busy === "test-video" ? "检查中…" : "检查视频配置"}
                  </Button>
                </div>
              )}
              {role === "video" && (
                <Collapsible className="video-model-advanced video-adapter-settings">
                  <CollapsibleTrigger>
                    视频接口映射 <small>仅当厂商接口与默认协议不兼容时展开</small>
                  </CollapsibleTrigger>
                  {!data.assignments.video ? (
                    <div className="settings-hint">
                      先在上方分配视频模型，再配置该厂商的异步生成接口。
                    </div>
                  ) : (
                    <>
                      <p className="adapter-vendor-label">
                        当前视频服务：
                        {
                          data.vendors.find((item) => item.id === data.assignments.video?.vendorId)
                            ?.name
                        }{" "}
                        · {data.assignments.video.modelId}
                      </p>
                      <div className="video-settings-grid">
                        <Label className="settings-field">
                          提交任务路径
                          <Input
                            value={videoModelDraft.submitPath}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, submitPath: e.target.value })
                            }
                            placeholder="/v1/videos"
                          />
                        </Label>
                        <Label className="settings-field">
                          任务查询路径
                          <Input
                            value={videoModelDraft.statusPath}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, statusPath: e.target.value })
                            }
                            placeholder="/v1/videos/{taskId}"
                          />
                          <small>必须包含 {"{taskId}"}。</small>
                        </Label>
                        <Label className="settings-field">
                          提示词字段
                          <Input
                            value={videoModelDraft.promptField}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                promptField: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          模型字段
                          <Input
                            value={videoModelDraft.modelField}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, modelField: e.target.value })
                            }
                            placeholder="model；留空不发送"
                          />
                        </Label>
                        <Label className="settings-field">
                          时长字段
                          <Input
                            value={videoModelDraft.durationField}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                durationField: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          画面比例字段
                          <Input
                            value={videoModelDraft.aspectRatioField}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                aspectRatioField: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          参考图字段
                          <Input
                            value={videoModelDraft.imageField}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, imageField: e.target.value })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          提交返回的任务 ID 路径
                          <Input
                            value={videoModelDraft.taskIdPath}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, taskIdPath: e.target.value })
                            }
                            placeholder="id 或 data.task_id"
                          />
                        </Label>
                        <Label className="settings-field">
                          任务状态字段
                          <Input
                            value={videoModelDraft.statusField}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                statusField: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          完成视频 URL 字段
                          <Input
                            value={videoModelDraft.videoUrlPath}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                videoUrlPath: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          错误信息字段
                          <Input
                            value={videoModelDraft.errorPath}
                            onChange={(e) =>
                              setVideoModelDraft({ ...videoModelDraft, errorPath: e.target.value })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          成功状态
                          <Input
                            value={videoModelDraft.successStatuses}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                successStatuses: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          失败状态
                          <Input
                            value={videoModelDraft.failureStatuses}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                failureStatuses: e.target.value,
                              })
                            }
                          />
                        </Label>
                        <Label className="settings-field">
                          单镜头超时（秒）
                          <Input
                            type="number"
                            min={30}
                            max={3600}
                            value={videoModelDraft.timeoutSeconds}
                            onChange={(e) =>
                              setVideoModelDraft({
                                ...videoModelDraft,
                                timeoutSeconds: Number(e.target.value),
                              })
                            }
                          />
                        </Label>
                      </div>
                      <div className="video-settings-actions">
                        <span>需为异步任务接口；模型生成服务会计费，按镜头调用。</span>
                        <Button
                          variant="default"
                          onClick={() => void saveVideoAdapter()}
                          disabled={Boolean(busy)}
                        >
                          <Save size={15} />
                          {busy === "save-video-adapter" ? "保存中…" : "保存厂商视频映射"}
                        </Button>
                      </div>
                    </>
                  )}
                </Collapsible>
              )}
              <div className="privacy-note">
                <ShieldCheck size={15} />
                <span>
                  文本/图片按配置的 API
                  路径发送兼容格式。视频接口各家差异较大，须先配置服务级异步字段映射；未拿到真实厂商协议与凭据前，不能声称已验证厂商端到端出片。
                </span>
              </div>
            </div>
          ) : (
            <div className="video-settings-body">
              <div className="video-provider-intro">
                <div className="video-provider-icon">
                  <Video size={20} />
                </div>
                <div>
                  <b>ComfyUI 工作流引擎</b>
                  <p>ComfyUI 与厂商视频模型并列；视频模块可以选择任一已配置引擎。</p>
                </div>
              </div>
              <div className="video-settings-grid">
                <Label className="settings-field">
                  ComfyUI 地址
                  <Input
                    value={videoDraft.baseUrl}
                    onChange={(e) => setVideoDraft({ ...videoDraft, baseUrl: e.target.value })}
                    placeholder="http://127.0.0.1:8188"
                  />
                </Label>
              </div>
              <Label className="settings-field">
                提示词节点 ID
                <Input
                  value={videoDraft.promptNodeId}
                  onChange={(e) => setVideoDraft({ ...videoDraft, promptNodeId: e.target.value })}
                  placeholder="例如 6"
                />
              </Label>
              <Collapsible className="video-model-advanced">
                <CollapsibleTrigger>
                  更多工作流参数 <small>时长、参考图和超时设置</small>
                </CollapsibleTrigger>
                <div className="video-settings-grid">
                  <Label className="settings-field">
                    任务超时（秒）
                    <Input
                      type="number"
                      min={30}
                      max={3600}
                      value={videoDraft.timeoutSeconds}
                      onChange={(e) =>
                        setVideoDraft({ ...videoDraft, timeoutSeconds: Number(e.target.value) })
                      }
                    />
                  </Label>
                  <Label className="settings-field">
                    提示词字段
                    <Input
                      value={videoDraft.promptField}
                      onChange={(e) =>
                        setVideoDraft({ ...videoDraft, promptField: e.target.value })
                      }
                      placeholder="text"
                    />
                  </Label>
                  <Label className="settings-field">
                    时长节点 ID
                    <Input
                      value={videoDraft.durationNodeId}
                      onChange={(e) =>
                        setVideoDraft({ ...videoDraft, durationNodeId: e.target.value })
                      }
                    />
                  </Label>
                  <Label className="settings-field">
                    时长字段
                    <Input
                      value={videoDraft.durationField}
                      onChange={(e) =>
                        setVideoDraft({ ...videoDraft, durationField: e.target.value })
                      }
                      placeholder="length"
                    />
                  </Label>
                  <Label className="settings-field">
                    参考图节点 ID
                    <Input
                      value={videoDraft.imageNodeId}
                      onChange={(e) =>
                        setVideoDraft({ ...videoDraft, imageNodeId: e.target.value })
                      }
                    />
                  </Label>
                  <Label className="settings-field">
                    图片字段
                    <Input
                      value={videoDraft.imageField}
                      onChange={(e) => setVideoDraft({ ...videoDraft, imageField: e.target.value })}
                      placeholder="image"
                    />
                  </Label>
                </div>
              </Collapsible>
              <Label className="settings-field workflow-json-label">
                工作流内容
                <Textarea
                  value={videoDraft.workflowJson}
                  onChange={(e) => setVideoDraft({ ...videoDraft, workflowJson: e.target.value })}
                  placeholder="粘贴从 ComfyUI 导出的 API 格式工作流 JSON。"
                  spellCheck={false}
                />
              </Label>
              <div className="video-settings-actions">
                <div className="settings-actions">
                  <Button
                    variant="outline"
                    onClick={() => void testComfy()}
                    disabled={Boolean(busy)}
                  >
                    <PlugZap size={15} />
                    {busy === "test-comfy" ? "测试中…" : "测试 ComfyUI"}
                  </Button>
                  <Button
                    variant="default"
                    onClick={() => void saveComfy()}
                    disabled={Boolean(busy)}
                  >
                    <Save size={15} />
                    {busy === "save-comfy" ? "保存中…" : "保存工作流"}
                  </Button>
                </div>
                <span>ComfyUI 测试只检查服务，不提交任务。</span>
              </div>
              <div className="privacy-note">
                <ShieldCheck size={15} />
                <span>需导入可运行的视频工作流及依赖节点；生成结果保存在本地项目数据目录。</span>
              </div>
            </div>
          )}
          <footer className="model-page-footer">
            <span>
              <ShieldCheck size={14} /> LOCAL-FIRST · 厂商密钥服务端加密
            </span>
            <span>
              当前连接 {configuredVendors.length} 家厂商 · {modelCount} 个模型 · {assignedCount}/3
              个用途已分配
            </span>
          </footer>
        </div>
      </section>
    </main>
  );
}

function ModelSettingsSidebar({
  tab,
  vendorCount,
  modelCount,
  onNavigate,
  onBack,
}: {
  tab: Tab;
  vendorCount: number;
  modelCount: number;
  onNavigate: (tab: Tab) => void;
  onBack: () => void;
}) {
  return (
    <aside className="model-settings-sidebar" aria-label="模型中心导航">
      <div className="model-sidebar-brand">
        <div className="brand-mark">
          <span className="brand-sun" />
          <span className="brand-line" />
        </div>
        <div>
          <b>
            orange<span>comedy</span>
          </b>
          <small>AI DRAMA STUDIO</small>
        </div>
      </div>
      <Button size="default" variant="outline" className="model-sidebar-workspace" onClick={onBack}>
        <ArrowLeft size={15} />
        回到工作台
      </Button>
      <span className="model-sidebar-label">模型中心</span>
      <Button
        unstyled
        variant="default"
        size="default"
        className={tab === "vendors" ? "model-sidebar-link selected" : "model-sidebar-link"}
        onClick={() => onNavigate("vendors")}
      >
        <Server size={16} />
        <span>厂商接入</span>
        <i>{vendorCount}</i>
      </Button>
      <Button
        unstyled
        variant="default"
        size="default"
        className={tab === "catalog" ? "model-sidebar-link selected" : "model-sidebar-link"}
        onClick={() => onNavigate("catalog")}
      >
        <Activity size={16} />
        <span>模型目录</span>
        <i>{modelCount}</i>
      </Button>
      <Button
        unstyled
        variant="default"
        size="default"
        className={tab === "assignments" ? "model-sidebar-link selected" : "model-sidebar-link"}
        onClick={() => onNavigate("assignments")}
      >
        <Cpu size={16} />
        <span>模型分配</span>
      </Button>
      <Button
        unstyled
        variant="default"
        size="default"
        className={tab === "comfyui" ? "model-sidebar-link selected" : "model-sidebar-link"}
        onClick={() => onNavigate("comfyui")}
      >
        <Video size={16} />
        <span>ComfyUI</span>
      </Button>
      <Button
        unstyled
        variant="default"
        size="default"
        className={tab === "logs" ? "model-sidebar-link selected" : "model-sidebar-link"}
        onClick={() => onNavigate("logs")}
      >
        <ScrollText size={16} />
        <span>错误日志</span>
      </Button>
      <div className="model-sidebar-bottom">
        <ShieldCheck size={15} />
        <span>密钥仅在服务端加密保存</span>
      </div>
    </aside>
  );
}

function ErrorLogsPanel({
  logs,
  loading,
  query,
  onQueryChange,
  onRefresh,
  onClear,
}: {
  logs: ErrorLogRecord[];
  loading: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const filtered = logs.filter((log) =>
    `${log.module} ${log.action} ${log.statusCode ?? ""} ${log.message}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const actionLabel = (action: string) =>
    ({
      "test-vendor-model": "模型连接测试",
      "test-vendor": "厂商鉴权测试",
      "fetch-vendor-models": "获取模型目录",
      "creative-pipeline": "AI 创作流程",
      "render-job": "视频渲染任务",
      "character-image": "角色参考图生成",
      "shot-image": "分镜关键帧生成",
      "save-vendor": "保存厂商配置",
      "save-video-provider": "保存 ComfyUI 配置",
    })[action] ?? action;
  const formatTime = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat("zh-CN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).format(date);
  };
  return (
    <section className="error-logs-panel">
      <div className="error-logs-toolbar">
        <div>
          <b>服务错误记录</b>
          <span>最多保留最近 500 条，仅保存脱敏后的错误摘要。</span>
        </div>
        <div>
          <Button variant="outline" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            刷新
          </Button>
          <Button variant="outline" onClick={onClear} disabled={!logs.length || loading}>
            <X size={14} />
            清空
          </Button>
        </div>
      </div>
      <Label className="error-log-search">
        <Search size={15} />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索模块、错误码或详情"
        />
        <span>{filtered.length} 条</span>
      </Label>
      {loading && !logs.length ? (
        <div className="error-log-empty">
          <LoaderCircle className="spin" size={18} />
          正在读取错误记录…
        </div>
      ) : filtered.length ? (
        <div className="error-log-list">
          {filtered.map((log) => (
            <article className="error-log-item" key={log.id}>
              <div className="error-log-item-head">
                <span className="error-log-mark">
                  <X size={13} />
                </span>
                <div>
                  <b>{log.module}</b>
                  <span>{actionLabel(log.action)}</span>
                </div>
                {log.statusCode && (
                  <i
                    className={
                      log.statusCode >= 500 ? "error-log-code server-error" : "error-log-code"
                    }
                  >
                    {log.statusCode}
                  </i>
                )}
                <time>
                  <Clock3 size={12} />
                  {formatTime(log.createdAt)}
                </time>
              </div>
              <p>{log.message}</p>
            </article>
          ))}
        </div>
      ) : (
        <div className="error-log-empty">
          <div className="vendor-empty-icon">
            <Check size={20} />
          </div>
          <b>{query ? "没有匹配的错误记录" : "暂时没有错误记录"}</b>
          <span>
            {query
              ? "试试其他关键词或错误码。"
              : "模型连接、创作和渲染失败时，脱敏后的信息会显示在这里。"}
          </span>
        </div>
      )}
      <div className="privacy-note">
        <ShieldCheck size={15} />
        <span>
          日志不会记录 API Key、请求头或完整生成提示词；清空操作会立即删除当前保存的记录。
        </span>
      </div>
    </section>
  );
}

function ModelPageHeader({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  return (
    <header className="model-page-topbar">
      <div className="model-page-brand">
        <div className="brand-mark">
          <span className="brand-sun" />
          <span className="brand-line" />
        </div>
        <div>
          <b>
            orange<span>comedy</span>
          </b>
          <small>AI DRAMA STUDIO</small>
        </div>
      </div>
      <div className="model-page-breadcrumb">
        <span>工作台</span>
        <ChevronRight size={14} />
        <b>模型与服务</b>
      </div>
      {!embedded && (
        <Button size="default" variant="outline" className="model-page-back" onClick={onBack}>
          <ArrowLeft size={15} /> 回到工作台
        </Button>
      )}
    </header>
  );
}
