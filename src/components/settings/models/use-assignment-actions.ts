import type { ModelAssignments, VideoModelSettings, VideoProviderSettings } from "@/lib/types";
import { request, Role, roles } from "./model-settings-config";
import type { ModelSettingsState } from "./use-model-settings-state";
export function useAssignmentActions(state: ModelSettingsState) {
  const {
    setBusy,
    setError,
    setMessage,
    loadSettings,
    setData,
    refreshProviders,
    videoModelDraft,
    setVideoModelDraft,
    videoDraft,
    setVideoDraft,
  } = state;
  async function assignModel(nextRole: Role, value: string) {
    if (!value) return false;
    const [vendorId, ...modelParts] = value.split("::");
    const modelId = modelParts.join("::");
    setBusy(`assign-${nextRole}`);
    setError("");
    setMessage("");
    try {
      const result = await request<{ assignments: ModelAssignments }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({
          action: "configure-purpose-model",
          kind: nextRole,
          vendorId,
          modelId,
        }),
      });
      const latest = await loadSettings();
      setData((current) => ({
        ...current,
        assignments: result.assignments,
        vendors: latest.vendors,
      }));
      await refreshProviders();
      setMessage(
        `${roles.find((item) => item.id === nextRole)?.label}已切换为 ${latest.vendors.find((vendor) => vendor.id === vendorId)?.name ?? "厂商"} · ${modelId}`,
      );
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "模型分配失败");
      return false;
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
  return { assignModel, saveVideoAdapter, saveComfy, testComfy };
}
