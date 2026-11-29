import type { ErrorLogRecord, VideoModelSettings, VideoProviderSettings } from "@/lib/types";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotificationChannel } from "@/components/ui/notifications";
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
  const tab = embedded ? resolveInitialTab(initialTab) : localTab;
  const [vendorDetailOpen, setVendorDetailOpen] = useState(Boolean(initialVendorId));
  const [localRole] = useState<Role>(
    initialTab === "image" ? "image" : initialTab === "video" ? "video" : initialRole,
  );
  const role = embedded
    ? initialTab === "image"
      ? "image"
      : initialTab === "video"
        ? "video"
        : initialRole
    : localRole;
  const [data, setData] = useState<SettingsResponse>(blankData());
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogVendorFilter, setCatalogVendorFilter] = useState("all");
  const [catalogRoleFilter, setCatalogRoleFilter] = useState<Role | "all">("all");
  const [logs, setLogs] = useState<ErrorLogRecord[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logQuery, setLogQuery] = useState("");
  const [draft, setDraft] = useState<VendorDraft>(blankVendor());
  const [videoDraft, setVideoDraft] = useState<VideoProviderSettings>(blankVideo());
  const [videoModelDraft, setVideoModelDraft] = useState<VideoModelSettings>(blankVideoModel());
  const [busy, setBusy] = useState("");
  const { setError, setNotice: setMessage } = useNotificationChannel();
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
    if (embedded) {
      onNavigateTab?.(nextTab, role);
      return;
    }
    const query = new URLSearchParams({ tab: nextTab });
    if (nextTab === "assignments") query.set("kind", role);
    router.replace(`/settings/models?${query.toString()}`, { scroll: false });
  }
  useEffect(() => {
    void request<SettingsResponse>("/api/settings")
      .then((result) => {
        setData(result);
        setVideoDraft(result.video);
        setVideoModelDraft(result.videoModel);
        const requested =
          initialTab === "image" ? "image" : initialTab === "video" ? "video" : "text";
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
