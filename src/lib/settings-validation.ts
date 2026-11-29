import type { ValidationResult } from "./request-validation";
import type {
  ModelKind,
  VendorModel,
  VendorModelKind,
  VideoModelSettings,
  VideoProviderSettings,
} from "./types";

type ConnectionInput = {
  id?: string;
  baseUrl?: string;
  apiKey?: string;
  modelsPath?: string;
  authHeader?: string;
  authPrefix?: string;
};
export type ProfileCommand =
  | (ConnectionInput & { action: "test"; kind: ModelKind; model?: string; endpointPath?: string })
  | {
      action: "save";
      kind: ModelKind;
      id?: string;
      name: string;
      baseUrl: string;
      model: string;
      apiKey?: string;
      makeActive: boolean;
    }
  | { action: "activate" | "delete"; kind: ModelKind; id: string };
export type VendorCommand =
  | (ConnectionInput & {
      action: "save-vendor";
      name: string;
      baseUrl: string;
      models: VendorModel[];
      chatCompletionsPath?: string;
      imageGenerationPath?: string;
      videoAdapter?: Partial<VideoModelSettings>;
      testConnection: boolean;
    })
  | (ConnectionInput & { action: "test-vendor" | "fetch-vendor-models" })
  | {
      action: "save-vendor-model-catalogs";
      catalogs: Array<{ vendorId: string; models: VendorModel[] }>;
    }
  | {
      action: "test-vendor-model" | "assign-model" | "configure-purpose-model";
      kind: VendorModelKind;
      vendorId: string;
      modelId: string;
    }
  | { action: "delete-vendor"; id: string };
export type VideoCommand =
  | { action: "test-video"; baseUrl?: string }
  | { action: "test-video-model"; baseUrl: string }
  | (ConnectionInput & { action: "list-video-models"; baseUrl: string })
  | (Omit<VideoModelSettings, "hasApiKey"> & { action: "save-video-model"; apiKey?: string });
export type SettingsCommand = ProfileCommand | VendorCommand | VideoCommand;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("请求内容必须是 JSON 对象。");
  return value as Record<string, unknown>;
}
function string(value: unknown, field: string, fallback?: string): string {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "string" || value.length > 1_000_000)
    throw new Error(`${field}必须是有效的字符串。`);
  return value;
}
function optionalString(value: unknown, field: string): string | undefined {
  return value === undefined ? undefined : string(value, field);
}
function identifier(value: unknown, field: string, maxLength: number): string {
  const result = string(value, field).trim();
  if (!result || result.length > maxLength)
    throw new Error(`${field}必须为 1–${maxLength} 个字符。`);
  return result;
}
function kind(value: unknown): VendorModelKind {
  if (value === "text" || value === "image" || value === "video") return value;
  throw new Error("模型用途无效。");
}
function profileKind(value: unknown): ModelKind {
  const result = kind(value);
  if (result === "video") throw new Error("此操作只支持文本或图像模型。");
  return result;
}
function timeout(value: unknown): number {
  if (value === undefined) return 900;
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("超时时间必须为有效数字。");
  return value;
}
function stringArray(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 2_000) throw new Error("模型列表格式无效。");
  return value.map((item) => string(item, "模型名称"));
}
function models(value: unknown): VendorModel[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 2_000) throw new Error("模型目录格式无效。");
  return value.map((item) => {
    const model = record(item);
    const id = string(model.id, "模型编号");
    if (!id.trim()) throw new Error("模型编号不能为空。");
    if (!Array.isArray(model.capabilities)) throw new Error("模型用途必须为数组。");
    return {
      id,
      name: string(model.name, "模型名称", id),
      capabilities: [...new Set(model.capabilities.map(kind))],
    };
  });
}
function connection(value: Record<string, unknown>): ConnectionInput {
  return {
    id: optionalString(value.id, "厂商编号"),
    baseUrl: optionalString(value.baseUrl, "服务地址"),
    apiKey: optionalString(value.apiKey, "API Key"),
    modelsPath: optionalString(value.modelsPath, "模型目录路径"),
    authHeader: optionalString(value.authHeader, "鉴权 Header"),
    authPrefix: optionalString(value.authPrefix, "鉴权前缀"),
  };
}
const mappingFields = [
  "name",
  "baseUrl",
  "model",
  "modelsPath",
  "submitPath",
  "statusPath",
  "authHeader",
  "authPrefix",
  "modelField",
  "promptField",
  "durationField",
  "aspectRatioField",
  "imageField",
  "taskIdPath",
  "statusField",
  "videoUrlPath",
  "errorPath",
  "successStatuses",
  "failureStatuses",
] as const;
function videoAdapter(value: unknown): Partial<VideoModelSettings> | undefined {
  if (value === undefined) return undefined;
  const input = record(value);
  const result: Partial<VideoModelSettings> = {};
  for (const field of mappingFields) {
    if (input[field] !== undefined) result[field] = string(input[field], field);
  }
  if (input.timeoutSeconds !== undefined) result.timeoutSeconds = timeout(input.timeoutSeconds);
  return result;
}
function videoModel(input: Record<string, unknown>): Omit<VideoModelSettings, "hasApiKey"> {
  return {
    vendorId: optionalString(input.vendorId, "厂商编号"),
    name: string(input.name, "名称", ""),
    baseUrl: string(input.baseUrl, "地址", ""),
    model: string(input.model, "模型"),
    modelsPath: string(input.modelsPath, "目录路径", "/v1/models"),
    availableModels: stringArray(input.availableModels),
    submitPath: string(input.submitPath, "提交路径"),
    statusPath: string(input.statusPath, "查询路径"),
    authHeader: string(input.authHeader, "鉴权 Header", "Authorization"),
    authPrefix: string(input.authPrefix, "鉴权前缀", "Bearer "),
    modelField: string(input.modelField, "模型字段", ""),
    promptField: string(input.promptField, "提示词字段"),
    durationField: string(input.durationField, "时长字段", ""),
    aspectRatioField: string(input.aspectRatioField, "比例字段", ""),
    imageField: string(input.imageField, "参考图字段", ""),
    taskIdPath: string(input.taskIdPath, "任务编号字段"),
    statusField: string(input.statusField, "状态字段"),
    videoUrlPath: string(input.videoUrlPath, "视频地址字段"),
    errorPath: string(input.errorPath, "错误字段", ""),
    successStatuses: string(input.successStatuses, "成功状态"),
    failureStatuses: string(input.failureStatuses, "失败状态"),
    timeoutSeconds: timeout(input.timeoutSeconds),
  };
}

export function parseSettingsCommand(value: unknown): ValidationResult<SettingsCommand> {
  try {
    const input = record(value);
    switch (input.action) {
      case "test":
        return {
          ok: true,
          data: {
            ...connection(input),
            action: input.action,
            kind: profileKind(input.kind),
            model: optionalString(input.model, "模型"),
            endpointPath: optionalString(input.endpointPath, "测试路径"),
          },
        };
      case "save":
        return {
          ok: true,
          data: {
            action: input.action,
            kind: profileKind(input.kind),
            id: optionalString(input.id, "模型编号"),
            name: string(input.name, "名称"),
            baseUrl: string(input.baseUrl, "地址"),
            model: string(input.model, "模型"),
            apiKey: optionalString(input.apiKey, "API Key"),
            makeActive: input.makeActive === true,
          },
        };
      case "activate":
      case "delete":
        return {
          ok: true,
          data: {
            action: input.action,
            kind: profileKind(input.kind),
            id: string(input.id, "模型编号"),
          },
        };
      case "save-vendor":
        return {
          ok: true,
          data: {
            ...connection(input),
            action: input.action,
            name: string(input.name, "厂商名称"),
            baseUrl: string(input.baseUrl, "厂商地址"),
            models: models(input.models),
            chatCompletionsPath: optionalString(input.chatCompletionsPath, "文本路径"),
            imageGenerationPath: optionalString(input.imageGenerationPath, "图片路径"),
            videoAdapter: videoAdapter(input.videoAdapter),
            testConnection: input.testConnection === true,
          },
        };
      case "test-vendor":
      case "fetch-vendor-models":
        return { ok: true, data: { ...connection(input), action: input.action } };
      case "save-vendor-model-catalogs": {
        if (!Array.isArray(input.catalogs) || input.catalogs.length > 200)
          throw new Error("模型目录格式不正确。");
        const catalogs = input.catalogs.map((item) => {
          const catalog = record(item);
          if (!Array.isArray(catalog.models)) throw new Error("模型目录格式不正确。");
          return { vendorId: string(catalog.vendorId, "厂商编号"), models: models(catalog.models) };
        });
        return { ok: true, data: { action: input.action, catalogs } };
      }
      case "test-vendor-model":
      case "assign-model":
      case "configure-purpose-model":
        return {
          ok: true,
          data: {
            action: input.action,
            kind: kind(input.kind),
            vendorId: identifier(input.vendorId, "厂商编号", 200),
            modelId: identifier(input.modelId, "模型编号", 200),
          },
        };
      case "delete-vendor":
        return { ok: true, data: { action: input.action, id: string(input.id, "厂商编号") } };
      case "test-video":
        return {
          ok: true,
          data: { action: input.action, baseUrl: optionalString(input.baseUrl, "ComfyUI 地址") },
        };
      case "test-video-model":
        return {
          ok: true,
          data: { action: input.action, baseUrl: string(input.baseUrl, "服务地址") },
        };
      case "list-video-models":
        return {
          ok: true,
          data: {
            ...connection(input),
            action: input.action,
            baseUrl: string(input.baseUrl, "服务地址"),
          },
        };
      case "save-video-model":
        return {
          ok: true,
          data: {
            ...videoModel(input),
            action: input.action,
            apiKey: optionalString(input.apiKey, "API Key"),
          },
        };
      default:
        return { ok: false, error: "不支持的设置操作。" };
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "设置请求格式无效。" };
  }
}

export function parseVideoProviderInput(value: unknown): ValidationResult<VideoProviderSettings> {
  try {
    const input = record(value);
    return {
      ok: true,
      data: {
        baseUrl: string(input.baseUrl, "ComfyUI 地址"),
        workflowJson: string(input.workflowJson, "工作流 JSON"),
        promptNodeId: string(input.promptNodeId, "提示词节点"),
        promptField: string(input.promptField, "提示词字段", "text"),
        durationNodeId: string(input.durationNodeId, "时长节点", ""),
        durationField: string(input.durationField, "时长字段", "length"),
        imageNodeId: string(input.imageNodeId, "图片节点", ""),
        imageField: string(input.imageField, "图片字段", "image"),
        timeoutSeconds: timeout(input.timeoutSeconds),
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "视频配置格式无效。" };
  }
}
