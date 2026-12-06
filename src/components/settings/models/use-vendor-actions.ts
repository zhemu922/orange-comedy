import type { ModelAssignments, ModelVendor } from "@/lib/types";
import { workspacePaths } from "@/lib/workspace-routes";
import { blankVendor, request, VendorDraft, vendorDraftFrom } from "./model-settings-config";
import type { ModelSettingsState } from "./use-model-settings-state";
export function useVendorActions(
  state: ModelSettingsState,
  syncVendorCatalog: (vendorId: string, vendor?: ModelVendor) => Promise<boolean>,
) {
  const {
    setDraft,
    setError,
    setMessage,
    setVendorDetailOpen,
    setTab,
    router,
    draft,
    data,
    setBusy,
    setData,
    refreshProviders,
  } = state;
  function selectVendor(vendor: ModelVendor) {
    setDraft(vendorDraftFrom(vendor));
    setError("");
    setMessage("");
    setVendorDetailOpen(true);
    setTab("vendors");
    router.push(workspacePaths.vendor(vendor.id));
  }
  function addVendor() {
    setDraft(blankVendor());
    setError("");
    setMessage("");
    setVendorDetailOpen(true);
    setTab("vendors");
    router.push(workspacePaths.vendor("new"));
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
        `模型目录可读取 · ${result.modelCount} 个模型 · ${result.latencyMs} ms。此结果只验证列表接口，不代表模型可以生成。`,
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
      if (draft.id !== result.vendor.id) router.replace(workspacePaths.vendor(result.vendor.id));
      const catalogSynced = await syncVendorCatalog(result.vendor.id, result.vendor);
      try {
        await refreshProviders();
      } catch {
        setError("厂商连接已保存，但项目状态暂时未能刷新。重新进入项目后会再次检查。");
      }
      if (catalogSynced) setMessage("厂商连接已保存，模型目录已自动同步，可以直接配置创作用途。");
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
      setDraft(result.vendors[0] ? vendorDraftFrom(result.vendors[0]) : blankVendor());
      setVendorDetailOpen(false);
      await refreshProviders();
      router.replace(workspacePaths.models("vendors"));
      setMessage("厂商连接已删除。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除厂商失败");
    } finally {
      setBusy("");
    }
  }
  return { selectVendor, addVendor, hasVendorChanges, testVendor, saveVendor, deleteVendor };
}
