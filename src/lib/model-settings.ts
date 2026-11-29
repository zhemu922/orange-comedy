import "server-only";

import { randomUUID } from "node:crypto";
import {
  assignedVendor,
  cleanEndpointPath,
  defaultEndpointFromCatalog,
  decrypt,
  encrypt,
  envProfile,
  loadStore,
  resolveModelEndpoint,
  safeVideoAdapter,
  saveStore,
  storeAssignments,
  vendorModel,
  vendorPublic,
} from "./model-settings-store";
export {
  fetchModelVendorCatalog,
  fetchVideoModelCatalog,
  testModelProfile,
  testModelVendor,
  testVideoModelEndpoint,
} from "./model-connection-tests";
import type { StoredProfile, StoredVendor } from "./model-settings-store";
import type {
  ModelAssignments,
  ModelKind,
  ModelProfile,
  ModelVendor,
  VendorModel,
  VendorModelKind,
  VideoModelSettings,
} from "./types";

export {
  getDirectVideoModelConfig,
  getSavedVideoModelApiKey,
  getVendorCatalogConfig,
  getVendorModelProfile,
  getVendorVideoModelConfig,
  getVideoModelSettings,
  getVideoProviderSettings,
  saveVideoModelSettings,
  saveVideoProviderSettings,
} from "./model-video-settings";
export { resolveModelEndpoint };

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

export function assignVendorModel(
  kind: VendorModelKind,
  vendorId: string,
  modelId: string,
  confirmPurpose = false,
) {
  const store = loadStore();
  const vendor = (store.vendors ?? []).find((item) => item.id === vendorId && item.active);
  modelId = modelId.trim();
  if (!modelId || modelId.length > 200) throw new Error("模型 ID 必须为 1–200 个字符。");
  if (confirmPurpose && (!vendor || !vendor.encryptedApiKey))
    throw new Error("请先保存有效的厂商连接与密钥。");
  let model = vendor ? vendorModel(vendor, modelId) : null;
  if (confirmPurpose && vendor) {
    if (!model) {
      if (vendor.models.length >= 200) throw new Error("该厂商模型目录已达上限。");
      model = { id: modelId, name: modelId, capabilities: [kind] };
      vendor.models.push(model);
    } else if (!model.capabilities.includes(kind)) {
      model.capabilities.push(kind);
    }
  }
  if (!vendor || !model) throw new Error("请选择已保存的厂商和该厂商目录里的模型。");
  if (!model.capabilities.includes(kind)) throw new Error("请在创作配置中确认该模型的用途后保存。");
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
