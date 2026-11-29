import {
  assignVendorModel,
  deleteModelVendor,
  fetchModelVendorCatalog,
  getDirectVideoModelConfig,
  getModelAssignments,
  getVendorCatalogConfig,
  getVendorModelProfile,
  listModelVendors,
  saveModelVendor,
  saveVendorModelCatalogs,
  testModelProfile,
  testModelVendor,
} from "@/lib/model-settings";
import type { VendorCommand } from "@/lib/settings-validation";
import "server-only";
import { SettingsOperationError } from "./settings-error";

function connectionFor(
  input: Extract<VendorCommand, { action: "test-vendor" | "fetch-vendor-models" }>,
) {
  const saved = input.id ? getVendorCatalogConfig(input.id) : null;
  const baseUrl = input.baseUrl ?? saved?.baseUrl ?? "";
  let sameSavedOrigin = false;
  try {
    sameSavedOrigin = Boolean(
      saved &&
      new URL(saved.baseUrl).href.replace(/\/$/, "") === new URL(baseUrl).href.replace(/\/$/, ""),
    );
  } catch {
    /* An invalid endpoint cannot reuse saved credentials. */
  }
  const apiKey = input.apiKey?.trim() || (sameSavedOrigin ? saved?.apiKey : "") || "";
  if (!apiKey)
    throw new SettingsOperationError(
      "请填写 API Key；如复用保存的 Key，服务地址需与该厂商配置一致。",
    );
  return {
    baseUrl,
    apiKey,
    modelsPath: input.modelsPath ?? saved?.modelsPath ?? "/v1/models",
    authHeader: input.authHeader ?? saved?.authHeader ?? "Authorization",
    authPrefix: input.authPrefix ?? saved?.authPrefix ?? "Bearer ",
  };
}

export async function executeVendorCommand(input: VendorCommand) {
  switch (input.action) {
    case "save-vendor": {
      const vendor = saveModelVendor(input);
      return { vendor, vendors: listModelVendors(), assignments: getModelAssignments() };
    }
    case "save-vendor-model-catalogs":
      return saveVendorModelCatalogs(input.catalogs);
    case "test-vendor":
      return testModelVendor(connectionFor(input));
    case "fetch-vendor-models": {
      const config = connectionFor(input);
      return {
        models: await fetchModelVendorCatalog(
          config.baseUrl,
          config.apiKey,
          config.authHeader,
          config.authPrefix,
          config.modelsPath,
        ),
      };
    }
    case "delete-vendor":
      deleteModelVendor(input.id);
      return { vendors: listModelVendors(), assignments: getModelAssignments() };
    case "assign-model":
    case "configure-purpose-model":
      assignVendorModel(
        input.kind,
        input.vendorId,
        input.modelId,
        input.action === "configure-purpose-model",
      );
      return { assignments: getModelAssignments() };
    case "test-vendor-model": {
      if (input.kind === "video") {
        const config = getDirectVideoModelConfig();
        if (!config || config.vendorId !== input.vendorId || config.model !== input.modelId)
          throw new SettingsOperationError("视频模型尚未分配；请到模型厂商模块选择该模型。", 409);
        return {
          ok: true,
          message: "视频模型已匹配厂商凭据与异步任务映射。为避免测试产生费用，未提交生成任务。",
        };
      }
      const profile = getVendorModelProfile(input.vendorId, input.modelId, input.kind);
      if (!profile)
        throw new SettingsOperationError(
          "尚未配置或分配该用途的模型，请先到模型厂商模块选择厂商模型。",
          409,
          "MODEL_NOT_ASSIGNED",
          input.kind,
        );
      if (input.kind === "image") {
        const vendor = getVendorCatalogConfig(input.vendorId);
        if (!vendor)
          throw new SettingsOperationError(
            "厂商连接不可用，请重新保存厂商配置。",
            409,
            "MODEL_NOT_ASSIGNED",
            input.kind,
          );
        return {
          ...(await testModelVendor(vendor)),
          message: "厂商鉴权与模型目录可用；为避免扣费，未提交图像生成任务。",
        };
      }
      return testModelProfile({
        kind: input.kind,
        apiKey: profile.apiKey,
        baseUrl: profile.baseUrl,
        model: profile.model,
        authHeader: profile.authHeader,
        authPrefix: profile.authPrefix,
        endpointPath: profile.chatCompletionsPath,
      });
    }
  }
}
