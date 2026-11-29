import "server-only";

import type { ModelKind, ModelProfile, VideoModelSettings, VideoProviderSettings } from "./types";
import {
  assignedVendor,
  defaultEndpointFromCatalog,
  decrypt,
  loadStore,
  safeVideoAdapter,
  saveStore,
  storeAssignments,
  vendorModel,
  type StoredVendorVideoAdapter,
} from "./model-settings-store";

export function getVideoProviderSettings(): VideoProviderSettings {
  const configured = loadStore().video;
  return (
    configured ?? {
      baseUrl: process.env.COMFYUI_BASE_URL || "http://127.0.0.1:8188",
      workflowJson: "",
      promptNodeId: process.env.COMFYUI_PROMPT_NODE_ID || "",
      promptField: process.env.COMFYUI_PROMPT_FIELD || "text",
      durationNodeId: process.env.COMFYUI_DURATION_NODE_ID || "",
      durationField: process.env.COMFYUI_DURATION_FIELD || "length",
      imageNodeId: process.env.COMFYUI_IMAGE_NODE_ID || "",
      imageField: process.env.COMFYUI_IMAGE_FIELD || "image",
      timeoutSeconds: Math.max(30, Number(process.env.COMFYUI_TIMEOUT_SECONDS) || 900),
    }
  );
}

export function saveVideoProviderSettings(input: VideoProviderSettings) {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.baseUrl.trim());
  } catch {
    throw new Error("请输入有效的 ComfyUI 地址");
  }
  if (!["http:", "https:"].includes(parsedUrl.protocol))
    throw new Error("ComfyUI 地址只支持 HTTP 或 HTTPS");
  if (parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash)
    throw new Error("ComfyUI 地址中不能嵌入用户名、密码、查询参数或片段");
  if (!input.workflowJson.trim()) throw new Error("请粘贴 ComfyUI API 格式的工作流 JSON");
  let workflow: unknown;
  try {
    workflow = JSON.parse(input.workflowJson);
  } catch {
    throw new Error("工作流 JSON 格式无效");
  }
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow))
    throw new Error("工作流必须是 ComfyUI 节点对象");
  if (!input.promptNodeId.trim()) throw new Error("请填写提示词节点 ID");
  const safe: VideoProviderSettings = {
    ...input,
    baseUrl: parsedUrl.toString().replace(/\/$/, ""),
    promptNodeId: input.promptNodeId.trim(),
    promptField: input.promptField.trim() || "text",
    durationNodeId: input.durationNodeId.trim(),
    durationField: input.durationField.trim() || "length",
    imageNodeId: input.imageNodeId.trim(),
    imageField: input.imageField.trim() || "image",
    timeoutSeconds: Math.min(3600, Math.max(30, Number(input.timeoutSeconds) || 900)),
  };
  const store = loadStore();
  store.video = safe;
  saveStore(store);
  return safe;
}

export function getVideoModelSettings(): VideoModelSettings {
  const store = loadStore();
  const assigned = assignedVendor(store, "video");
  if (assigned) {
    const adapter = safeVideoAdapter(assigned.vendor.videoAdapter);
    return {
      ...adapter,
      vendorId: assigned.vendor.id,
      name: assigned.vendor.name,
      baseUrl: assigned.vendor.baseUrl,
      model: assigned.model.id,
      modelsPath: assigned.vendor.modelsPath,
      availableModels: assigned.vendor.models.map((item) => item.id),
      authHeader: assigned.vendor.authHeader,
      authPrefix: assigned.vendor.authPrefix,
      hasApiKey: Boolean(assigned.vendor.encryptedApiKey),
    };
  }
  const configured = loadStore().videoModel;
  if (configured) {
    return {
      vendorId: configured.vendorId,
      name: configured.name,
      baseUrl: configured.baseUrl,
      model: configured.model,
      ...safeVideoAdapter(configured),
      modelsPath: configured.modelsPath || "/v1/models",
      availableModels: Array.isArray(configured.availableModels) ? configured.availableModels : [],
      hasApiKey: Boolean(configured.encryptedApiKey),
    };
  }
  return {
    name: "我的视频服务",
    baseUrl: "",
    model: "",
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
  };
}

export function getDirectVideoModelConfig(): (VideoModelSettings & { apiKey: string }) | null {
  const store = loadStore();
  const assigned = assignedVendor(store, "video");
  if (assigned && assigned.vendor.videoAdapter) {
    return {
      ...safeVideoAdapter(assigned.vendor.videoAdapter),
      vendorId: assigned.vendor.id,
      name: assigned.vendor.name,
      baseUrl: assigned.vendor.baseUrl,
      model: assigned.model.id,
      modelsPath: assigned.vendor.modelsPath,
      availableModels: assigned.vendor.models.map((item) => item.id),
      authHeader: assigned.vendor.authHeader,
      authPrefix: assigned.vendor.authPrefix,
      hasApiKey: Boolean(assigned.vendor.encryptedApiKey),
      apiKey: decrypt(assigned.vendor.encryptedApiKey),
    };
  }
  const configured = loadStore().videoModel;
  if (!configured?.baseUrl || !configured.model || !configured.encryptedApiKey) return null;
  const { encryptedApiKey, ...settings } = configured;
  return { ...settings, hasApiKey: true, apiKey: decrypt(encryptedApiKey) };
}

export function getVendorCatalogConfig(vendorId: string): {
  baseUrl: string;
  apiKey: string;
  modelsPath: string;
  authHeader: string;
  authPrefix: string;
  chatCompletionsPath: string;
  imageGenerationPath: string;
  videoAdapter?: StoredVendorVideoAdapter;
} | null {
  const vendor = (loadStore().vendors ?? []).find((item) => item.id === vendorId && item.active);
  if (!vendor?.encryptedApiKey) return null;
  return {
    baseUrl: vendor.baseUrl,
    apiKey: decrypt(vendor.encryptedApiKey),
    modelsPath: vendor.modelsPath,
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    chatCompletionsPath:
      vendor.chatCompletionsPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "chat/completions"),
    imageGenerationPath:
      vendor.imageGenerationPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "images/generations"),
    videoAdapter: vendor.videoAdapter,
  };
}

export function getVendorModelProfile(
  vendorId: string,
  modelId: string,
  kind: ModelKind,
): (ModelProfile & { apiKey: string }) | null {
  const store = loadStore();
  const vendor = (store.vendors ?? []).find((item) => item.id === vendorId && item.active);
  if (!vendor?.encryptedApiKey || !vendorModel(vendor, modelId)) return null;
  return {
    id: `vendor:${vendor.id}:${modelId}`,
    kind,
    name: vendor.name,
    baseUrl: vendor.baseUrl.replace(/\/$/, ""),
    model: modelId,
    hasApiKey: true,
    active: true,
    lastTestedAt: vendor.lastTestedAt,
    apiKey: decrypt(vendor.encryptedApiKey),
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    chatCompletionsPath:
      vendor.chatCompletionsPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "chat/completions"),
    imageGenerationPath:
      vendor.imageGenerationPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "images/generations"),
  };
}

export function getVendorVideoModelConfig(
  vendorId: string,
  modelId: string,
): (VideoModelSettings & { apiKey: string }) | null {
  const store = loadStore();
  const vendor = (store.vendors ?? []).find((item) => item.id === vendorId && item.active);
  if (!vendor?.encryptedApiKey || !vendorModel(vendor, modelId)) return null;
  return {
    ...safeVideoAdapter(vendor.videoAdapter),
    vendorId: vendor.id,
    name: vendor.name,
    baseUrl: vendor.baseUrl,
    model: modelId,
    modelsPath: vendor.modelsPath,
    availableModels: vendor.models.map((item) => item.id),
    hasApiKey: true,
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    apiKey: decrypt(vendor.encryptedApiKey),
  };
}

export function getSavedVideoModelApiKey(baseUrl: string): string | null {
  const configured = loadStore().videoModel;
  if (!configured?.encryptedApiKey) return null;
  try {
    const normalize = (value: string) => new URL(value.trim()).href.replace(/\/$/, "");
    if (normalize(configured.baseUrl) !== normalize(baseUrl)) return null;
    return decrypt(configured.encryptedApiKey);
  } catch {
    return null;
  }
}

export function saveVideoModelSettings(
  input: Omit<VideoModelSettings, "hasApiKey"> & { apiKey?: string },
): VideoModelSettings {
  const store = loadStore();
  const assignments = storeAssignments(store);
  const vendorId = input.vendorId || assignments.video?.vendorId;
  const vendor = (store.vendors ?? []).find((item) => item.id === vendorId && item.active);
  if (!vendor) throw new Error("请先到「模型厂商」配置服务，并在「模型分配」中选择视频模型。");
  const model = input.model.trim().slice(0, 200) || assignments.video?.modelId || "";
  if (!vendorModel(vendor, model))
    throw new Error("当前视频模型不属于所选厂商目录，请先重新选择模型。");
  const cleanPath = (value: string, label: string, allowTaskId = false) => {
    const result = value.trim();
    if (
      !result ||
      !result.startsWith("/") ||
      result.startsWith("//") ||
      result.includes("\\") ||
      (!allowTaskId && result.includes("{taskId}"))
    ) {
      throw new Error(`${label}须为以 / 开头的站内 API 路径。`);
    }
    if (result.split("/").some((part) => part === ".."))
      throw new Error(`${label}不能包含 .. 路径段。`);
    if (allowTaskId && (result.match(/\{taskId\}/g) ?? []).length !== 1)
      throw new Error(`${label}必须且只能包含一个 {taskId}。`);
    return result;
  };
  const submitPath = cleanPath(input.submitPath, "提交路径");
  const statusPath = cleanPath(input.statusPath, "查询路径", true);
  const cleanField = (value: string, label: string, optional = false) => {
    const result = value.trim();
    if (optional && !result) return "";
    if (
      !result ||
      result.length > 120 ||
      result
        .split(".")
        .some(
          (part) =>
            !/^[A-Za-z0-9_-]+$/.test(part) ||
            ["__proto__", "prototype", "constructor"].includes(part),
        )
    )
      throw new Error(`${label}须为有效的字段路径，例如 data.task_id。`);
    return result;
  };
  const safe: StoredVendorVideoAdapter = {
    submitPath,
    statusPath,
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    modelField: cleanField(input.modelField, "模型字段", true),
    promptField: cleanField(input.promptField, "提示词字段"),
    durationField: cleanField(input.durationField, "时长字段", true),
    aspectRatioField: cleanField(input.aspectRatioField, "画面比例字段", true),
    imageField: cleanField(input.imageField, "参考图字段", true),
    taskIdPath: cleanField(input.taskIdPath, "任务 ID 返回字段"),
    statusField: cleanField(input.statusField, "状态返回字段"),
    videoUrlPath: cleanField(input.videoUrlPath, "视频地址返回字段"),
    errorPath: cleanField(input.errorPath, "错误信息返回字段", true),
    successStatuses: input.successStatuses
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .join(","),
    failureStatuses: input.failureStatuses
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .join(","),
    timeoutSeconds: Math.min(3600, Math.max(30, Number(input.timeoutSeconds) || 900)),
  };
  vendor.videoAdapter = safe;
  store.vendors = (store.vendors ?? []).map((item) => (item.id === vendor.id ? vendor : item));
  assignments.video = { vendorId: vendor.id, modelId: model };
  store.assignments = assignments;
  delete store.videoModel;
  saveStore(store);
  return {
    ...safe,
    vendorId: vendor.id,
    name: vendor.name,
    baseUrl: vendor.baseUrl,
    model,
    modelsPath: vendor.modelsPath,
    availableModels: vendor.models.map((item) => item.id),
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    hasApiKey: true,
  };
}
