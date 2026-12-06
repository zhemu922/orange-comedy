import type { ErrorLogRecord, VideoModelSettings, VideoProviderSettings } from "@/lib/types";
import { workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";
import { useNotificationChannel } from "@/components/ui/notifications";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import {
  blankData,
  blankVendor,
  blankVideo,
  blankVideoModel,
  ModelSettingsOptions,
  Providers,
  request,
  resolveInitialTab,
  Role,
  roles,
  SettingsResponse,
  Tab,
  VendorDraft,
  vendorDraftFrom,
} from "./model-settings-config";

type SettingsCache = {
  data: SettingsResponse;
  providers: Providers;
};

let settingsCache: SettingsCache | null = null;

function roleFromTab(tab: IncomingTabLike, fallback: Role): Role {
  if (tab === "image") return "image";
  if (tab === "video") return "video";
  return fallback === "image" || fallback === "video" ? fallback : "text";
}

type IncomingTabLike = ModelSettingsOptions["initialTab"];

function applySettingsResult(
  result: SettingsResponse,
  initialTab: IncomingTabLike,
  initialVendorId: string | undefined,
  setData: (value: SettingsResponse) => void,
  setVideoDraft: (value: VideoProviderSettings) => void,
  setVideoModelDraft: (value: VideoModelSettings) => void,
  setDraft: (value: VendorDraft) => void,
  setVendorDetailOpen: (value: boolean) => void,
  setError: (value: string) => void,
  setMessage: (value: string) => void,
) {
  setData(result);
  setVideoDraft(result.video);
  setVideoModelDraft(result.videoModel);
  const requested = initialTab === "image" ? "image" : initialTab === "video" ? "video" : "text";
  const assignedId = result.assignments[requested]?.vendorId;
  const first = initialVendorId
    ? result.vendors.find((vendor) => vendor.id === initialVendorId)
    : (assignedId && result.vendors.find((item) => item.id === assignedId)) ||
      result.vendors.find(
        (item) => !item.id.startsWith("legacy:") && !item.id.startsWith("environment-"),
      );
  if (first) setDraft(vendorDraftFrom(first));
  if (initialVendorId && initialVendorId !== "new" && !first) {
    setVendorDetailOpen(false);
    setError("厂商不存在或已删除。");
  }
  if (
    result.vendors.some(
      (item) => item.id.startsWith("legacy:") || item.id.startsWith("environment-"),
    )
  ) {
    setMessage("已检测到旧模型连接；它们已迁移为厂商记录。请确认厂商地址与模型用途后继续使用。");
  }
}

export function useModelSettingsState({
  initialTab = "overview",
  initialRole = "text",
  initialVendorId,
  embedded = false,
  onNavigateTab,
  onBack,
}: ModelSettingsOptions) {
  const router = useRouter();
  const [localTab, setTab] = useState<Tab>(() => resolveInitialTab(initialTab));
  const [localRole, setRole] = useState<Role>(() => roleFromTab(initialTab, initialRole));
  const [vendorDetailOpen, setVendorDetailOpen] = useState(Boolean(initialVendorId));
  const cached = settingsCache;
  const [data, setData] = useState<SettingsResponse>(() => cached?.data ?? blankData());
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogVendorFilter, setCatalogVendorFilter] = useState("all");
  const [catalogRoleFilter, setCatalogRoleFilter] = useState<Role | "all">("all");
  const [logs, setLogs] = useState<ErrorLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logQuery, setLogQuery] = useState("");
  const [draft, setDraft] = useState<VendorDraft>(() => {
    if (!cached) return blankVendor();
    const requested = initialTab === "image" ? "image" : initialTab === "video" ? "video" : "text";
    const assignedId = cached.data.assignments[requested]?.vendorId;
    const first = initialVendorId
      ? cached.data.vendors.find((vendor) => vendor.id === initialVendorId)
      : (assignedId && cached.data.vendors.find((item) => item.id === assignedId)) ||
        cached.data.vendors.find(
          (item) => !item.id.startsWith("legacy:") && !item.id.startsWith("environment-"),
        );
    return first ? vendorDraftFrom(first) : blankVendor();
  });
  const [videoDraft, setVideoDraft] = useState<VideoProviderSettings>(
    () => cached?.data.video ?? blankVideo(),
  );
  const [videoModelDraft, setVideoModelDraft] = useState<VideoModelSettings>(
    () => cached?.data.videoModel ?? blankVideoModel(),
  );
  const [busy, setBusy] = useState("");
  const { setError, setNotice: setMessage } = useNotificationChannel();
  const workspace = useWorkspace();
  const [showKey, setShowKey] = useState(false);
  const [loaded, setLoaded] = useState(() => Boolean(cached));
  const [providers, setProviders] = useState<Providers>(
    () =>
      cached?.providers ?? {
        text: false,
        image: false,
        video: false,
        ffmpeg: false,
        videoEngines: { comfyui: false, model: false },
      },
  );
  const tab = localTab;
  const role = localRole;

  useEffect(() => {
    setTab(resolveInitialTab(initialTab));
    setRole(roleFromTab(initialTab, initialRole));
    setVendorDetailOpen(Boolean(initialVendorId));
  }, [initialTab, initialRole, initialVendorId]);

  async function refreshProviders() {
    const latestProviders = await workspace.refreshProviders();
    setProviders(latestProviders);
    if (settingsCache) settingsCache = { ...settingsCache, providers: latestProviders };
    return latestProviders;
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
    setVideoDraft(result.video);
    setVideoModelDraft(result.videoModel);
    settingsCache = {
      data: result,
      providers: settingsCache?.providers ?? providers,
    };
    return result;
  }
  function navigateTab(nextTab: Tab) {
    setTab(nextTab);
    setError("");
    setMessage("");
    if (nextTab === "vendors") setVendorDetailOpen(false);
    if (nextTab === "logs") void refreshErrorLogs();
    if (embedded) {
      onNavigateTab?.(nextTab, role);
      return;
    }
    startTransition(() => {
      router.replace(workspacePaths.models(nextTab, role), { scroll: false });
    });
  }
  useEffect(() => {
    let cancelled = false;
    const hadCache = Boolean(settingsCache);
    void request<SettingsResponse>("/api/settings")
      .then((result) => {
        if (cancelled) return;
        applySettingsResult(
          result,
          initialTab,
          initialVendorId,
          setData,
          setVideoDraft,
          setVideoModelDraft,
          setDraft,
          setVendorDetailOpen,
          setError,
          setMessage,
        );
        void refreshProviders()
          .then((latestProviders) => {
            if (cancelled) return;
            settingsCache = { data: result, providers: latestProviders };
          })
          .catch(() => {
            if (cancelled) return;
            settingsCache = {
              data: result,
              providers: settingsCache?.providers ?? providers,
            };
          });
        if (initialTab === "logs") void refreshErrorLogs();
        setLoaded(true);
      })
      .catch((e) => {
        if (cancelled) return;
        if (!hadCache) setError(e instanceof Error ? e.message : "无法读取模型中心配置");
        setLoaded(true);
      });
    // Initial destination only; refreshes are explicit after saves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const configuredVendors = data.vendors.filter(
    (vendor) => !vendor.id.startsWith("legacy:") && !vendor.id.startsWith("environment-"),
  );
  const catalogRows = configuredVendors.flatMap((vendor) =>
    vendor.models.map((model) => ({ vendor, model })),
  );
  const modelCount = catalogRows.length;
  const assignedCount = roles.filter(({ id }) => data.assignments[id]).length;

  return {
    router,
    tab,
    setTab,
    vendorDetailOpen,
    setVendorDetailOpen,
    role,
    data,
    setData,
    catalogQuery,
    setCatalogQuery,
    catalogVendorFilter,
    setCatalogVendorFilter,
    catalogRoleFilter,
    setCatalogRoleFilter,
    logs,
    setLogs,
    logsLoading,
    setLogsLoading,
    logQuery,
    setLogQuery,
    draft,
    setDraft,
    videoDraft,
    setVideoDraft,
    videoModelDraft,
    setVideoModelDraft,
    busy,
    setBusy,
    setError,
    setMessage,
    showKey,
    setShowKey,
    loaded,
    setLoaded,
    providers,
    setProviders,
    configuredVendors,
    catalogRows,
    modelCount,
    assignedCount,
    refreshProviders,
    refreshErrorLogs,
    clearErrorHistory,
    loadSettings,
    navigateTab,
    embedded,
    onBack,
  };
}
export type ModelSettingsState = ReturnType<typeof useModelSettingsState>;
