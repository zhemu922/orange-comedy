import "server-only";

import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getDataDirectory } from "./database";
import type {
  ModelAssignments,
  ModelKind,
  ModelProfile,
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

export function getModelProfile(kind: ModelKind): (ModelProfile & { apiKey: string }) | null {
  const store = loadStore();
  const assigned = assignedVendor(store, kind);
  if (assigned) {
    return {
      id: `vendor:${assigned.vendor.id}:${assigned.model.id}`,
      kind,
      name: assigned.vendor.name,
      baseUrl: assigned.vendor.baseUrl.replace(/\/$/, ""),
      model: assigned.model.id,
      hasApiKey: Boolean(assigned.vendor.encryptedApiKey),
      active: true,
      lastTestedAt: assigned.vendor.lastTestedAt,
      authHeader: assigned.vendor.authHeader,
      authPrefix: assigned.vendor.authPrefix,
      modelsPath: assigned.vendor.modelsPath,
      chatCompletionsPath: assigned.vendor.chatCompletionsPath,
      imageGenerationPath: assigned.vendor.imageGenerationPath,
      apiKey: decrypt(assigned.vendor.encryptedApiKey),
    };
  }
  const profile =
    store.profiles.find((item) => item.kind === kind && item.active) ?? envProfile(kind);
  if (!profile) return null;
  const apiKey = profile.id.startsWith("environment-")
    ? ((kind === "text" ? process.env.OPENAI_API_KEY : process.env.IMAGE_API_KEY) ?? "")
    : decrypt(profile.encryptedApiKey);
  return {
    id: profile.id,
    kind: profile.kind,
    name: profile.name,
    baseUrl: profile.baseUrl.replace(/\/$/, ""),
    model: profile.model,
    hasApiKey: Boolean(apiKey),
    active: profile.active,
    lastTestedAt: profile.lastTestedAt,
    apiKey,
  };
}

export function getModelProfileById(
  kind: ModelKind,
  id: string,
): (ModelProfile & { apiKey: string }) | null {
  if (id.startsWith("environment-")) return getModelProfile(kind);
  const profile = loadStore().profiles.find((item) => item.kind === kind && item.id === id);
  if (!profile) return null;
  return {
    id: profile.id,
    kind: profile.kind,
    name: profile.name,
    baseUrl: profile.baseUrl.replace(/\/$/, ""),
    model: profile.model,
    hasApiKey: Boolean(profile.encryptedApiKey),
    active: profile.active,
    lastTestedAt: profile.lastTestedAt,
    apiKey: decrypt(profile.encryptedApiKey),
  };
}

export function listModelProfiles(): ModelProfile[] {
  const store = loadStore();
  const saved = store.profiles.map((item) => ({
    id: item.id,
    kind: item.kind,
    name: item.name,
    baseUrl: item.baseUrl,
    model: item.model,
    hasApiKey: Boolean(item.encryptedApiKey),
    active: item.active,
    lastTestedAt: item.lastTestedAt,
  }));
  for (const kind of ["text", "image"] as const) {
    if (!saved.some((item) => item.kind === kind && item.active)) {
      const env = envProfile(kind);
      if (env)
        saved.push({
          id: env.id,
          kind,
          name: env.name,
          baseUrl: env.baseUrl,
          model: env.model,
          hasApiKey: true,
          active: true,
          lastTestedAt: null,
        });
    }
  }
  return saved;
}

export function listModelVendors(): ModelVendor[] {
  const store = loadStore();
  const vendors = (store.vendors ?? []).map(vendorPublic);
  // Surface prior per-kind records as read-only connection cards until migrated by the user.
  for (const profile of store.profiles) {
    if (vendors.some((vendor) => vendor.id === `legacy:${profile.id}`)) continue;
    vendors.push({
      id: `legacy:${profile.id}`,
      name: `${profile.name} · 旧配置`,
      baseUrl: profile.baseUrl,
      modelsPath: "/models",
      authHeader: "Authorization",
      authPrefix: "Bearer ",
      chatCompletionsPath: "/chat/completions",
      imageGenerationPath: "/images/generations",
      models: [{ id: profile.model, name: profile.model, capabilities: [profile.kind] }],
      hasApiKey: Boolean(profile.encryptedApiKey),
      active: profile.active,
      lastTestedAt: profile.lastTestedAt,
    });
  }
  return vendors;
}

export function getModelAssignments(): ModelAssignments {
  const store = loadStore();
  const assignments = storeAssignments(store);
  for (const kind of ["text", "image"] as const) {
    if (!assignments[kind]) {
      const legacy = store.profiles.find((profile) => profile.kind === kind && profile.active);
      if (legacy) assignments[kind] = { vendorId: `legacy:${legacy.id}`, modelId: legacy.model };
      else if (envProfile(kind))
        assignments[kind] = { vendorId: `environment-${kind}`, modelId: envProfile(kind)!.model };
    }
  }
  if (!assignments.video && store.videoModel?.baseUrl && store.videoModel.model) {
    assignments.video = { vendorId: "legacy:video-model", modelId: store.videoModel.model };
  }
  return assignments;
}

export function saveModelVendor(input: {
  id?: string;
  name: string;
  baseUrl: string;
  modelsPath?: string;
  authHeader?: string;
  authPrefix?: string;
  apiKey?: string;
  models: VendorModel[];
  chatCompletionsPath?: string;
  imageGenerationPath?: string;
  videoAdapter?: Partial<VideoModelSettings>;
  testConnection?: boolean;
}): ModelVendor {
  const name = input.name.trim().slice(0, 100);
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error("请输入有效的厂商 API 根地址（包含 http:// 或 https://）");
  }
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("厂商 API 根地址必须是无凭据、无查询参数的 HTTP 或 HTTPS 地址。");
  }
  const modelsPath = input.modelsPath?.trim() || "/v1/models";
  if (!modelsPath.startsWith("/") || modelsPath.startsWith("//") || modelsPath.includes(".."))
    throw new Error("模型目录路径必须是服务内的绝对路径。");
  const authHeader = input.authHeader?.trim() || "Authorization";
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(authHeader)) throw new Error("鉴权 Header 名称无效。");
  if (!name) throw new Error("请填写厂商或中转站名称。");
  const models = [
    ...new Map(
      (input.models ?? []).flatMap((item) => {
        const id = typeof item.id === "string" ? item.id.trim().slice(0, 200) : "";
        if (!id) return [];
        const capabilities = [
          ...new Set(
            (item.capabilities ?? []).filter((kind): kind is VendorModelKind =>
              ["text", "image", "video"].includes(kind),
            ),
          ),
        ];
        return [
          [
            id,
            { id, name: (item.name || id).trim().slice(0, 200), capabilities } as VendorModel,
          ] as const,
        ];
      }),
    ),
  ]
    .map(([, model]) => model)
    .slice(0, 200);
  const store = loadStore();
  const previous = input.id
    ? (store.vendors ?? []).find((item) => item.id === input.id)
    : undefined;
  if (input.id?.startsWith("legacy:") || input.id?.startsWith("environment-"))
    throw new Error("舊版或環境配置不能覆蓋；請新增廠商配置後重新選擇模型。");
  let previousBaseUrl = "";
  try {
    if (previous?.baseUrl) previousBaseUrl = new URL(previous.baseUrl).href.replace(/\/$/, "");
  } catch {
    /* Require a fresh key after an invalid saved endpoint. */
  }
  const key =
    input.apiKey?.trim() ||
    (previousBaseUrl === parsed.href.replace(/\/$/, "") && previous?.encryptedApiKey
      ? decrypt(previous.encryptedApiKey)
      : "");
  if (!key) throw new Error("请填写此厂商的 API Key。");
  const now = previous?.lastTestedAt ?? null;
  const defaultAdapter = safeVideoAdapter({ ...previous?.videoAdapter, ...input.videoAdapter });
  const chatCompletionsPath = cleanEndpointPath(
    input.chatCompletionsPath?.trim() ||
      previous?.chatCompletionsPath ||
      defaultEndpointFromCatalog(modelsPath, "chat/completions"),
    "对话接口路径",
  );
  const imageGenerationPath = cleanEndpointPath(
    input.imageGenerationPath?.trim() ||
      previous?.imageGenerationPath ||
      defaultEndpointFromCatalog(modelsPath, "images/generations"),
    "图片接口路径",
  );
  const vendor: StoredVendor = {
    id: previous?.id ?? randomUUID(),
    name,
    baseUrl,
    modelsPath,
    authHeader,
    authPrefix: input.authPrefix ?? "Bearer ",
    chatCompletionsPath,
    imageGenerationPath,
    models,
    active: true,
    lastTestedAt: input.testConnection ? new Date().toISOString() : now,
    encryptedApiKey: encrypt(key),
    videoAdapter: defaultAdapter,
  };
  store.vendors = [...(store.vendors ?? []).filter((item) => item.id !== vendor.id), vendor];
  const assignments = storeAssignments(store);
  for (const kind of ["text", "image", "video"] as const) {
    if (assignments[kind]?.vendorId !== vendor.id) continue;
    const assignedModel = vendor.models.find((model) => model.id === assignments[kind]?.modelId);
    if (!assignedModel?.capabilities.includes(kind)) assignments[kind] = null;
  }
  store.assignments = assignments;
  saveStore(store);
  return vendorPublic(vendor);
}

export function saveVendorModelCatalogs(
  input: Array<{ vendorId: string; models: VendorModel[] }>,
): { vendors: ModelVendor[]; assignments: ModelAssignments } {
  const store = loadStore();
  const vendorMap = new Map((store.vendors ?? []).map((vendor) => [vendor.id, vendor]));
  const updatedVendorIds = new Set<string>();
  for (const entry of input) {
    if (entry.vendorId.startsWith("legacy:") || entry.vendorId.startsWith("environment-")) continue;
    const vendor = vendorMap.get(entry.vendorId);
    if (!vendor) throw new Error("找不到要保存模型目录的厂商。");
    updatedVendorIds.add(entry.vendorId);
    vendor.models = [
      ...new Map(
        (entry.models ?? []).flatMap((item) => {
          const id = typeof item.id === "string" ? item.id.trim().slice(0, 200) : "";
          if (!id) return [];
          const capabilities = [
            ...new Set(
              (item.capabilities ?? []).filter((kind): kind is VendorModelKind =>
                ["text", "image", "video"].includes(kind),
              ),
            ),
          ];
          return [
            [
              id,
              { id, name: (item.name || id).trim().slice(0, 200), capabilities } as VendorModel,
            ] as const,
          ];
        }),
      ),
    ]
      .map(([, model]) => model)
      .slice(0, 200);
  }
  const assignments = storeAssignments(store);
  for (const kind of ["text", "image", "video"] as const) {
    const assignment = assignments[kind];
    if (!assignment || !updatedVendorIds.has(assignment.vendorId)) continue;
    const vendor = vendorMap.get(assignment.vendorId);
    const model = vendor?.models.find((item) => item.id === assignment.modelId);
    if (!model?.capabilities.includes(kind)) assignments[kind] = null;
  }
  store.assignments = assignments;
  saveStore(store);
  return { vendors: listModelVendors(), assignments };
}

export async function testModelVendor(input: {
  baseUrl: string;
  apiKey: string;
  modelsPath?: string;
  authHeader?: string;
  authPrefix?: string;
}): Promise<{ ok: true; modelCount: number; latencyMs: number }> {
  const started = Date.now();
  const models = await fetchModelVendorCatalog(
    input.baseUrl,
    input.apiKey,
    input.authHeader || "Authorization",
    input.authPrefix ?? "Bearer ",
    input.modelsPath || "/v1/models",
  );
  return { ok: true, modelCount: models.length, latencyMs: Date.now() - started };
}

export function deleteModelVendor(id: string) {
  if (id.startsWith("legacy:") || id.startsWith("environment-"))
    throw new Error("舊版或環境配置不能在新廠商管理中刪除。");
  const store = loadStore();
  if (!(store.vendors ?? []).some((vendor) => vendor.id === id))
    throw new Error("找不到廠商配置。");
  store.vendors = (store.vendors ?? []).filter((vendor) => vendor.id !== id);
  const assignments = storeAssignments(store);
  for (const kind of ["text", "image", "video"] as const)
    if (assignments[kind]?.vendorId === id) assignments[kind] = null;
  store.assignments = assignments;
  saveStore(store);
}

export function assignVendorModel(kind: VendorModelKind, vendorId: string, modelId: string) {
  const store = loadStore();
  const vendor = (store.vendors ?? []).find((item) => item.id === vendorId && item.active);
  const model = vendor ? vendorModel(vendor, modelId) : null;
  if (!vendor || !model) throw new Error("请选择已保存的厂商和该厂商目录里的模型。");
  if (!model.capabilities.includes(kind))
    throw new Error(`所选模型没有标记为「${kind}」用途，请先在厂商模型目录中标记后再分配。`);
  const assignments = storeAssignments(store);
  assignments[kind] = { vendorId, modelId };
  store.assignments = assignments;
  if (kind === "text" || kind === "image") {
    store.profiles = store.profiles.map((profile) =>
      profile.kind === kind ? { ...profile, active: false } : profile,
    );
  }
  saveStore(store);
}

export function saveModelProfile(input: {
  id?: string;
  kind: ModelKind;
  name: string;
  baseUrl: string;
  model: string;
  apiKey?: string;
  makeActive?: boolean;
}): ModelProfile {
  const name = input.name.trim().slice(0, 80);
  const model = input.model.trim().slice(0, 160);
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error("请输入有效的服务地址（包含 http:// 或 https://）");
  }
  if (!["http:", "https:"].includes(parsed.protocol))
    throw new Error("服务地址只支持 HTTP 或 HTTPS");
  if (parsed.username || parsed.password || parsed.search || parsed.hash)
    throw new Error("请勿在服务地址中嵌入用户名、密码、查询参数或片段");
  if (!name || !model) throw new Error("服务名称和模型名称不能为空");

  const store = loadStore();
  const previous = input.id
    ? store.profiles.find((item) => item.id === input.id && item.kind === input.kind)
    : undefined;
  const key =
    input.apiKey?.trim() || (previous?.encryptedApiKey ? decrypt(previous.encryptedApiKey) : "");
  if (!key) throw new Error("请输入 API Key");
  const hasActiveProfile = store.profiles.some(
    (item) => item.kind === input.kind && item.active && item.id !== previous?.id,
  );
  const active = input.makeActive ?? previous?.active ?? !hasActiveProfile;
  const profile: StoredProfile = {
    id: previous?.id ?? randomUUID(),
    kind: input.kind,
    name,
    baseUrl,
    model,
    encryptedApiKey: encrypt(key),
    active,
    lastTestedAt: previous?.lastTestedAt ?? null,
  };
  if (input.makeActive === true)
    store.profiles = store.profiles.map((item) =>
      item.kind === input.kind ? { ...item, active: false } : item,
    );
  store.profiles = [...store.profiles.filter((item) => item.id !== profile.id), profile];
  saveStore(store);
  return {
    id: profile.id,
    kind: profile.kind,
    name: profile.name,
    baseUrl: profile.baseUrl,
    model: profile.model,
    active: profile.active,
    lastTestedAt: profile.lastTestedAt,
    hasApiKey: true,
  };
}

export function activateModelProfile(kind: ModelKind, id: string) {
  const store = loadStore();
  const target = store.profiles.find((item) => item.id === id && item.kind === kind);
  if (!target) throw new Error("找不到要启用的模型配置");
  store.profiles = store.profiles.map((item) =>
    item.kind === kind ? { ...item, active: item.id === id } : item,
  );
  saveStore(store);
}

export function deleteModelProfile(kind: ModelKind, id: string) {
  if (id.startsWith("environment-")) throw new Error("环境变量配置不能在这里删除");
  const store = loadStore();
  const target = store.profiles.find((item) => item.id === id && item.kind === kind);
  if (!target) throw new Error("找不到要删除的模型配置");
  store.profiles = store.profiles.filter((item) => item.id !== id);
  saveStore(store);
}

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

export async function testVideoModelEndpoint(
  baseUrl: string,
): Promise<{ ok: true; status: number; message: string }> {
  const parsed = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw new Error("服务地址只支持不含凭据的 HTTP 或 HTTPS 根地址。");
  const response = await fetch(parsed, {
    method: "HEAD",
    signal: AbortSignal.timeout(12_000),
    redirect: "manual",
  });
  if (response.status >= 500)
    throw new Error(`视频模型服务返回 ${response.status}；请检查服务地址。`);
  return {
    ok: true,
    status: response.status,
    message: `服务地址可访问（HTTP ${response.status}）。此检查不会提交生成任务，也不验证模型权限。`,
  };
}

export async function fetchVideoModelCatalog(
  baseUrl: string,
  apiKey: string,
  authHeader = "Authorization",
  authPrefix = "Bearer ",
  modelsPath = "/v1/models",
): Promise<string[]> {
  const parsed = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw new Error("请填写不含凭据的 HTTP 或 HTTPS 服务根地址。");
  const path = modelsPath.trim() || "/v1/models";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes(".."))
    throw new Error("模型列表路径必须是安全的站内 API 路径。");
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(authHeader)) throw new Error("鉴权 Header 名称无效。");
  const endpoint = resolveModelEndpoint(parsed.href, path);
  if (endpoint.origin !== parsed.origin) throw new Error("模型列表路径必须属于已配置服务地址。");
  const response = await fetch(endpoint, {
    headers: { [authHeader]: `${authPrefix}${apiKey}` },
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  if (!response.ok) {
    const detail = (await response.text()).replace(apiKey, "[redacted]").slice(0, 300);
    throw new Error(`读取视频模型列表失败（HTTP ${response.status}）：${detail}`);
  }
  const body = (await response.json()) as { data?: unknown; models?: unknown };
  const entries = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : [];
  const models = entries.flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const id = item.id ?? item.name ?? item.model;
    if (typeof id !== "string" || !id.trim()) return [];
    return [id.trim()];
  });
  return [...new Set(models)].slice(0, 100);
}

export async function fetchModelVendorCatalog(
  baseUrl: string,
  apiKey: string,
  authHeader = "Authorization",
  authPrefix = "Bearer ",
  modelsPath = "/v1/models",
): Promise<VendorModel[]> {
  const parsed = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw new Error("请填写不含凭据的 HTTP 或 HTTPS 服务根地址。");
  const path = modelsPath.trim() || "/v1/models";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes(".."))
    throw new Error("模型列表路径必须是安全的站内 API 路径。");
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(authHeader)) throw new Error("鉴权 Header 名称无效。");
  const endpoint = resolveModelEndpoint(parsed.href, path);
  if (endpoint.origin !== parsed.origin) throw new Error("模型列表路径必须属于已配置服务地址。");
  const response = await fetch(endpoint, {
    headers: { [authHeader]: `${authPrefix}${apiKey}` },
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  if (!response.ok) {
    const detail = (await response.text()).replace(apiKey, "[redacted]").slice(0, 300);
    throw new Error(`读取厂商模型列表失败（HTTP ${response.status}）：${detail}`);
  }
  const body = (await response.json()) as { data?: unknown; models?: unknown };
  const entries = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : [];
  const models = entries.flatMap((entry) => {
    if (typeof entry === "string")
      return [{ id: entry.trim(), name: entry.trim(), capabilities: [] as VendorModelKind[] }];
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    const id = item.id ?? item.name ?? item.model;
    if (typeof id !== "string" || !id.trim()) return [];
    const rawCapability = item.capabilities ?? item.capability ?? item.type ?? item.task;
    const capabilityText = Array.isArray(rawCapability)
      ? rawCapability.join(" ")
      : String(rawCapability ?? "");
    const capabilities = (["text", "image", "video"] as VendorModelKind[]).filter((kind) => {
      if (!capabilityText) return false;
      if (kind === "video")
        return /video|i2v|t2v|image.?to.?video|text.?to.?video/i.test(capabilityText);
      if (kind === "image") return /image|vision|img/i.test(capabilityText);
      return /text|chat|language|llm|completion/i.test(capabilityText);
    });
    return [{ id: id.trim(), name: String(item.name ?? id).trim(), capabilities }];
  });
  return [
    ...new Map(models.filter((item) => item.id).map((item) => [item.id, item])).values(),
  ].slice(0, 200);
}

export async function testModelProfile(input: {
  kind: ModelKind;
  baseUrl: string;
  model: string;
  apiKey: string;
  authHeader?: string;
  authPrefix?: string;
  endpointPath?: string;
}): Promise<{ ok: true; latencyMs: number; message: string }> {
  const started = Date.now();
  const baseUrl = input.baseUrl.trim().replace(/\/+$/, "");
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error("请输入有效的服务地址");
  }
  if (
    !["http:", "https:"].includes(parsedUrl.protocol) ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.search ||
    parsedUrl.hash
  )
    throw new Error("服务地址只支持不含凭据信息的 HTTP 或 HTTPS 根地址");
  const endpoint = resolveModelEndpoint(
    baseUrl,
    input.endpointPath || (input.kind === "text" ? "/chat/completions" : "/models"),
  );
  const authHeader = input.authHeader || "Authorization";
  const authValue = `${input.authPrefix ?? "Bearer "}${input.apiKey}`;
  const response = await fetch(
    endpoint,
    input.kind === "text"
      ? {
          method: "POST",
          headers: { [authHeader]: authValue, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: input.model,
            max_tokens: 8,
            temperature: 0,
            messages: [{ role: "user", content: "Reply only with OK." }],
          }),
          signal: AbortSignal.timeout(30_000),
        }
      : { headers: { [authHeader]: authValue }, signal: AbortSignal.timeout(20_000) },
  );
  if (!response.ok) {
    const detail = (await response.text()).replace(input.apiKey, "[redacted]").slice(0, 360);
    const location = `${endpoint.host}${endpoint.pathname}`;
    const hint =
      response.status === 451
        ? " 上游服务或中间代理拒绝了请求；这不是模型目录成功与否，也不能靠修改创作提示词解决。请核对服务商允许的地区/账号、正确 API 地址与代理出口，并向服务商确认该状态码。"
        : "";
    throw new Error(
      `连接测试失败 (${response.status})：${detail || response.statusText}；请求地址：${location}；模型：${input.model}.${hint}`,
    );
  }
  if (input.kind === "text") {
    const raw = await response.text();
    let payload: { choices?: Array<{ message?: { content?: unknown } }> };
    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      throw new Error(
        `模型服务返回 HTTP ${response.status}，但响应不是有效的 Chat Completions JSON；请求地址：${endpoint.host}${endpoint.pathname}；模型：${input.model}`,
      );
    }
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error(
        `模型服务返回 HTTP ${response.status}，但没有生成文本内容；请求地址：${endpoint.host}${endpoint.pathname}；模型：${input.model}`,
      );
    }
  } else {
    await response.body?.cancel();
  }
  return {
    ok: true,
    latencyMs: Date.now() - started,
    message:
      input.kind === "text"
        ? "文本模型已实际生成测试回复，可用于创作请求。"
        : "图片服务 API 可访问",
  };
}

export function markModelTested(kind: ModelKind, id?: string) {
  const store = loadStore();
  const profile = store.profiles.find(
    (item) => item.kind === kind && (id ? item.id === id : item.active),
  );
  if (profile) {
    profile.lastTestedAt = new Date().toISOString();
    saveStore(store);
  }
}
