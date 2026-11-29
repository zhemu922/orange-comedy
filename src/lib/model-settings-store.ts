import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getDataDirectory } from "./database";
import type {
  ModelAssignments,
  ModelKind,
  ModelVendor,
  VendorModel,
  VendorModelKind,
  VendorVideoAdapter,
  VideoModelSettings,
  VideoProviderSettings,
} from "./types";

interface StoredProfile {
  id: string;
  kind: ModelKind;
  name: string;
  baseUrl: string;
  model: string;
  encryptedApiKey: string;
  active: boolean;
  lastTestedAt: string | null;
}

interface StoredVideoModelSettings extends Omit<VideoModelSettings, "hasApiKey"> {
  encryptedApiKey: string;
}
type StoredVendorVideoAdapter = VendorVideoAdapter;
interface StoredVendor extends Omit<ModelVendor, "hasApiKey"> {
  encryptedApiKey: string;
  videoAdapter?: StoredVendorVideoAdapter;
}
interface Store {
  version: 1;
  profiles: StoredProfile[];
  video?: VideoProviderSettings;
  videoModel?: StoredVideoModelSettings;
  vendors?: StoredVendor[];
  assignments?: ModelAssignments;
}

const emptyAssignments = (): ModelAssignments => ({ text: null, image: null, video: null });

function defaultVideoAdapter(): StoredVendorVideoAdapter {
  return {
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
  };
}

function safeVideoAdapter(input?: Partial<VideoModelSettings>): StoredVendorVideoAdapter {
  const defaults = defaultVideoAdapter();
  const text = (key: keyof StoredVendorVideoAdapter) => {
    const value = input?.[key];
    return typeof value === "string" ? value : (defaults[key] as string);
  };
  return {
    submitPath: text("submitPath"),
    statusPath: text("statusPath"),
    authHeader: text("authHeader"),
    authPrefix: text("authPrefix"),
    modelField: text("modelField"),
    promptField: text("promptField"),
    durationField: text("durationField"),
    aspectRatioField: text("aspectRatioField"),
    imageField: text("imageField"),
    taskIdPath: text("taskIdPath"),
    statusField: text("statusField"),
    videoUrlPath: text("videoUrlPath"),
    errorPath: text("errorPath"),
    successStatuses: text("successStatuses"),
    failureStatuses: text("failureStatuses"),
    timeoutSeconds:
      typeof input?.timeoutSeconds === "number" && Number.isFinite(input.timeoutSeconds)
        ? Math.min(3600, Math.max(30, input.timeoutSeconds))
        : defaults.timeoutSeconds,
  };
}

function storeAssignments(store: Store): ModelAssignments {
  return { ...emptyAssignments(), ...(store.assignments ?? {}) };
}

function defaultEndpointFromCatalog(
  modelsPath: string | undefined,
  resource: "chat/completions" | "images/generations",
): string {
  const catalogPath = modelsPath?.trim().replace(/\/+$/, "") || "/v1/models";
  const versionPrefix = catalogPath.endsWith("/models")
    ? catalogPath.slice(0, -"/models".length)
    : "/v1";
  return `${versionPrefix || ""}/${resource}`;
}

export function resolveModelEndpoint(baseUrl: string, path: string): URL {
  const base = new URL(baseUrl);
  const pathname = base.pathname.replace(/\/+$/, "");
  const cleanPath = path.trim() || "/";
  if (pathname && (cleanPath === pathname || cleanPath.startsWith(`${pathname}/`)))
    return new URL(cleanPath, base.origin);
  return new URL(cleanPath.replace(/^\/+/, ""), `${base.href.replace(/\/+$/, "")}/`);
}

const storePath = () => join(getDataDirectory(), ".model-profiles.json");
const keyPath = () => join(getDataDirectory(), ".model-profiles.key");

function encryptionKey(): Buffer {
  const envKey = process.env.ORANGECOMEDY_ENCRYPTION_KEY;
  if (envKey) {
    const key = Buffer.from(envKey, "base64");
    if (key.length !== 32)
      throw new Error("ORANGECOMEDY_ENCRYPTION_KEY 必须是 32 字节密钥的 Base64 编码");
    return key;
  }
  const file = keyPath();
  if (!existsSync(file)) {
    try {
      writeFileSync(file, randomBytes(32), { mode: 0o600, flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  chmodSync(file, 0o600);
  const key = readFileSync(file);
  if (key.length !== 32) throw new Error("本地模型密钥文件无效，请检查 data/.model-profiles.key");
  return key;
}

function encrypt(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64")).join(".");
}

function decrypt(value: string): string {
  const [ivPart, tagPart, bodyPart] = value.split(".");
  if (!ivPart || !tagPart || bodyPart === undefined) throw new Error("已保存的模型凭据格式无效");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(bodyPart, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

function loadStore(): Store {
  const path = storePath();
  if (!existsSync(path)) return { version: 1, profiles: [] };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Store;
    if (parsed.version !== 1 || !Array.isArray(parsed.profiles))
      return { version: 1, profiles: [], vendors: [], assignments: emptyAssignments() };
    const store: Store = {
      ...parsed,
      profiles: parsed.profiles,
      vendors: Array.isArray(parsed.vendors) ? parsed.vendors : [],
      assignments: storeAssignments(parsed),
    };
    if (!Array.isArray(parsed.vendors)) return migrateLegacyVendorProfiles(store);
    let endpointDefaultsMigrated = false;
    for (const vendor of store.vendors ?? []) {
      if (
        vendor.chatCompletionsPath === "/chat/completions" &&
        vendor.modelsPath === "/v1/models"
      ) {
        vendor.chatCompletionsPath = "/v1/chat/completions";
        endpointDefaultsMigrated = true;
      }
      if (
        vendor.imageGenerationPath === "/images/generations" &&
        vendor.modelsPath === "/v1/models"
      ) {
        vendor.imageGenerationPath = "/v1/images/generations";
        endpointDefaultsMigrated = true;
      }
    }
    if (endpointDefaultsMigrated) saveStore(store);
    return store;
  } catch {
    throw new Error("模型配置文件无法读取；配置未被覆盖，请先备份并检查 data/.model-profiles.json");
  }
}

function migrateLegacyVendorProfiles(store: Store): Store {
  const vendors: StoredVendor[] = [];
  const assignments = emptyAssignments();
  const identify = (baseUrl: string, apiKey: string) =>
    `${new URL(baseUrl).href.replace(/\/$/, "")}\n${apiKey}`;
  const getOrCreate = (input: {
    name: string;
    baseUrl: string;
    apiKey: string;
    modelsPath?: string;
    authHeader?: string;
    authPrefix?: string;
    modelId: string;
    capability: VendorModelKind;
    adapter?: StoredVendorVideoAdapter;
  }) => {
    const key = identify(input.baseUrl, input.apiKey);
    let vendor = vendors.find(
      (candidate) => identify(candidate.baseUrl, decrypt(candidate.encryptedApiKey)) === key,
    );
    if (!vendor) {
      const { origin } = new URL(input.baseUrl);
      vendor = {
        id: randomUUID(),
        name: input.name || "模型服务",
        baseUrl: input.baseUrl.replace(/\/$/, ""),
        modelsPath: input.modelsPath || "/v1/models",
        authHeader: input.authHeader || "Authorization",
        authPrefix: input.authPrefix ?? "Bearer ",
        chatCompletionsPath: defaultEndpointFromCatalog(input.modelsPath, "chat/completions"),
        imageGenerationPath: defaultEndpointFromCatalog(input.modelsPath, "images/generations"),
        models: [],
        encryptedApiKey: encrypt(input.apiKey),
        active: true,
        lastTestedAt: null,
        videoAdapter: defaultVideoAdapter(),
      };
      void origin;
      vendors.push(vendor);
    }
    const found = vendor.models.find((item) => item.id === input.modelId);
    if (found) {
      if (!found.capabilities.includes(input.capability)) found.capabilities.push(input.capability);
    } else
      vendor.models.push({
        id: input.modelId,
        name: input.modelId,
        capabilities: [input.capability],
      });
    if (input.adapter) vendor.videoAdapter = input.adapter;
    return vendor;
  };
  for (const profile of store.profiles) {
    const key = profile.id.startsWith("environment-")
      ? ((profile.kind === "text" ? process.env.OPENAI_API_KEY : process.env.IMAGE_API_KEY) ?? "")
      : decrypt(profile.encryptedApiKey);
    if (!key || !profile.baseUrl || !profile.model) continue;
    try {
      const vendor = getOrCreate({
        name: profile.name,
        baseUrl: profile.baseUrl,
        apiKey: key,
        modelId: profile.model,
        capability: profile.kind,
      });
      if (profile.active && !assignments[profile.kind])
        assignments[profile.kind] = { vendorId: vendor.id, modelId: profile.model };
    } catch {
      // Leave invalid legacy configuration intact for the user to repair instead of blocking all settings.
      continue;
    }
  }
  for (const kind of ["text", "image"] as const) {
    if (assignments[kind]) continue;
    const env = envProfile(kind);
    if (!env) continue;
    const apiKey = (kind === "text" ? process.env.OPENAI_API_KEY : process.env.IMAGE_API_KEY) ?? "";
    if (!apiKey) continue;
    const vendor = getOrCreate({
      name: env.name,
      baseUrl: env.baseUrl,
      apiKey,
      modelId: env.model,
      capability: kind,
    });
    assignments[kind] = { vendorId: vendor.id, modelId: env.model };
  }
  const legacyVideo = store.videoModel;
  if (legacyVideo?.baseUrl && legacyVideo.model && legacyVideo.encryptedApiKey) {
    const apiKey = decrypt(legacyVideo.encryptedApiKey);
    const adapter = safeVideoAdapter(legacyVideo);
    try {
      const vendor = getOrCreate({
        name: legacyVideo.name,
        baseUrl: legacyVideo.baseUrl,
        apiKey,
        modelsPath: legacyVideo.modelsPath,
        authHeader: legacyVideo.authHeader,
        authPrefix: legacyVideo.authPrefix,
        modelId: legacyVideo.model,
        capability: "video",
        adapter,
      });
      for (const modelId of legacyVideo.availableModels ?? []) {
        if (!vendor.models.some((model) => model.id === modelId))
          vendor.models.push({ id: modelId, name: modelId, capabilities: [] });
      }
      assignments.video = { vendorId: vendor.id, modelId: legacyVideo.model };
    } catch {
      // Keep the prior video settings untouched if their service URL is malformed.
    }
  }
  store.vendors = vendors;
  store.assignments = assignments;
  store.profiles = [];
  if (assignments.video) delete store.videoModel;
  saveStore(store);
  return store;
}

function vendorModel(vendor: StoredVendor, modelId: string): VendorModel | null {
  return vendor.models.find((item) => item.id === modelId) ?? null;
}

function assignedVendor(
  store: Store,
  kind: VendorModelKind,
): { vendor: StoredVendor; model: VendorModel } | null {
  const assignment = storeAssignments(store)[kind];
  if (!assignment) return null;
  const vendor = (store.vendors ?? []).find(
    (item) => item.id === assignment.vendorId && item.active,
  );
  const model = vendor ? vendorModel(vendor, assignment.modelId) : null;
  return vendor && model ? { vendor, model } : null;
}

function vendorPublic(vendor: StoredVendor): ModelVendor {
  return {
    id: vendor.id,
    name: vendor.name,
    baseUrl: vendor.baseUrl,
    modelsPath: vendor.modelsPath,
    authHeader: vendor.authHeader,
    authPrefix: vendor.authPrefix,
    chatCompletionsPath:
      vendor.chatCompletionsPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "chat/completions"),
    imageGenerationPath:
      vendor.imageGenerationPath ||
      defaultEndpointFromCatalog(vendor.modelsPath, "images/generations"),
    models: Array.isArray(vendor.models)
      ? vendor.models.map((model) => ({
          id: model.id,
          name: model.name,
          capabilities: model.capabilities.filter((kind) =>
            ["text", "image", "video"].includes(kind),
          ),
        }))
      : [],
    hasApiKey: Boolean(vendor.encryptedApiKey),
    active: vendor.active,
    lastTestedAt: vendor.lastTestedAt,
    videoAdapter: safeVideoAdapter(vendor.videoAdapter),
  };
}

function saveStore(store: Store) {
  const path = storePath();
  const tempPath = `${path}.tmp`;
  writeFileSync(tempPath, JSON.stringify(store, null, 2), { mode: 0o600 });
  chmodSync(tempPath, 0o600);
  renameSync(tempPath, path);
  chmodSync(path, 0o600);
}

function cleanEndpointPath(value: string, label: string): string {
  const path = value.trim();
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.includes("\\") ||
    path.includes("..") ||
    path.includes("?") ||
    path.includes("#")
  ) {
    throw new Error(`${label}须为服务内以 / 开头的路径，不要附加查询参数。`);
  }
  return path;
}

function envProfile(kind: ModelKind): StoredProfile | null {
  if (kind === "text" && process.env.OPENAI_API_KEY && process.env.OPENAI_MODEL) {
    return {
      id: "environment-text",
      kind,
      name: "环境变量配置",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
      model: process.env.OPENAI_MODEL,
      encryptedApiKey: "",
      active: true,
      lastTestedAt: null,
    };
  }
  if (kind === "image" && process.env.IMAGE_API_KEY && process.env.IMAGE_MODEL) {
    return {
      id: "environment-image",
      kind,
      name: "环境变量配置",
      baseUrl: process.env.IMAGE_BASE_URL || "https://api.openai.com/v1",
      model: process.env.IMAGE_MODEL,
      encryptedApiKey: "",
      active: true,
      lastTestedAt: null,
    };
  }
  return null;
}

export {
  assignedVendor,
  cleanEndpointPath,
  defaultEndpointFromCatalog,
  defaultVideoAdapter,
  decrypt,
  encrypt,
  envProfile,
  loadStore,
  safeVideoAdapter,
  saveStore,
  storeAssignments,
  vendorModel,
  vendorPublic,
};

export type { Store, StoredProfile, StoredVendor, StoredVendorVideoAdapter };
