import type { ModelAssignments, ModelVendor, VendorModel } from "@/lib/types";
import { mergeVendorCatalog } from "@/lib/model-catalog";
import { request } from "./model-settings-config";
import type { ModelSettingsState } from "./use-model-settings-state";
export function useCatalogActions(state: ModelSettingsState) {
  const { configuredVendors, setBusy, setError, setMessage, setData } = state;
  async function syncVendorCatalog(vendorId: string, vendorOverride?: ModelVendor) {
    const vendor = vendorOverride ?? configuredVendors.find((item) => item.id === vendorId);
    if (!vendor || !vendor.hasApiKey) return false;

    setBusy(`sync-vendor:${vendorId}`);
    setError("");
    setMessage("");
    try {
      const result = await request<{ models: VendorModel[] }>("/api/settings", {
        method: "POST",
        body: JSON.stringify({ action: "fetch-vendor-models", id: vendor.id }),
      });
      const syncedModels = mergeVendorCatalog(vendor.models, result.models);
      const saved = await request<{ vendors: ModelVendor[]; assignments: ModelAssignments }>(
        "/api/settings",
        {
          method: "POST",
          body: JSON.stringify({
            action: "save-vendor-model-catalogs",
            catalogs: [{ vendorId: vendor.id, models: syncedModels }],
          }),
        },
      );
      setData((current) => ({
        ...current,
        vendors: saved.vendors,
        assignments: saved.assignments,
      }));
      setMessage(
        `已读取「${vendor.name}」的模型，当前目录共 ${syncedModels.length} 个；已保存的模型与用途已保留。`,
      );
      return true;
    } catch (e) {
      const detail = e instanceof Error ? e.message : `同步「${vendor.name}」模型目录失败`;
      setError(vendorOverride ? `厂商连接已保存，但自动同步模型目录失败：${detail}` : detail);
      return false;
    } finally {
      setBusy("");
    }
  }
  return { syncVendorCatalog };
}
