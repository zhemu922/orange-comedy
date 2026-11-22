import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  activateModelProfile,
  assignVendorModel,
  deleteModelProfile,
  deleteModelVendor,
  fetchModelVendorCatalog,
  fetchVideoModelCatalog,
  getModelAssignments,
  getModelProfileById,
  getSavedVideoModelApiKey,
  getVendorCatalogConfig,
  getDirectVideoModelConfig,
  getVideoModelSettings,
  getVendorModelProfile,
  getVideoProviderSettings,
  listModelProfiles,
  listModelVendors,
  markModelTested,
  saveModelProfile,
  saveModelVendor,
  saveVendorModelCatalogs,
  saveVideoModelSettings,
  saveVideoProviderSettings,
  testModelProfile,
  testModelVendor,
  testVideoModelEndpoint,
} from "@/lib/model-settings";
import type {
  ModelKind,
  VendorModel,
  VendorModelKind,
  VideoModelSettings,
  VideoProviderSettings,
} from "@/lib/types";
import { recordErrorLog } from "@/lib/error-logs";

export const runtime = "nodejs";

const isModelKind = (value: unknown): value is ModelKind => value === "text" || value === "image";

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  return NextResponse.json({
    models: listModelProfiles(),
    vendors: listModelVendors(),
    assignments: getModelAssignments(),
    video: getVideoProviderSettings(),
    videoModel: getVideoModelSettings(),
  });
}

export async function POST(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  const kind = body?.kind;
  try {
    if (action === "test" && isModelKind(kind)) {
      const id = typeof body?.id === "string" ? body.id : "";
      const saved = id ? getModelProfileById(kind, id) : null;
      const apiKey =
        typeof body?.apiKey === "string" && body.apiKey.trim()
          ? body.apiKey.trim()
          : (saved?.apiKey ?? "");
      const baseUrl = typeof body?.baseUrl === "string" ? body.baseUrl : (saved?.baseUrl ?? "");
      const model = typeof body?.model === "string" ? body.model : (saved?.model ?? "");
      if (!apiKey || !baseUrl || !model)
        return NextResponse.json(
          { error: "请先填写服务地址、模型名称和 API Key。" },
          { status: 400 },
        );
      const result = await testModelProfile({
        kind,
        apiKey,
        baseUrl,
        model,
        authHeader: typeof body?.authHeader === "string" ? body.authHeader : saved?.authHeader,
        authPrefix: typeof body?.authPrefix === "string" ? body.authPrefix : saved?.authPrefix,
        endpointPath: typeof body?.endpointPath === "string" ? body.endpointPath : undefined,
      });
      if (saved) markModelTested(kind, saved.id);
      return NextResponse.json(result);
    }
    if (action === "save" && isModelKind(kind)) {
      if (
        typeof body?.baseUrl !== "string" ||
        typeof body?.model !== "string" ||
        typeof body?.name !== "string"
      ) {
        return NextResponse.json({ error: "模型配置字段不完整。" }, { status: 400 });
      }
      const profile = saveModelProfile({
        id: typeof body.id === "string" ? body.id : undefined,
        kind,
        name: body.name,
        baseUrl: body.baseUrl,
        model: body.model,
        apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
        makeActive: body.makeActive === true,
      });
      return NextResponse.json({ profile, models: listModelProfiles() });
    }
    if (action === "activate" && isModelKind(kind) && typeof body?.id === "string") {
      activateModelProfile(kind, body.id);
      return NextResponse.json({ models: listModelProfiles() });
    }
    if (action === "delete" && isModelKind(kind) && typeof body?.id === "string") {
      deleteModelProfile(kind, body.id);
      return NextResponse.json({ models: listModelProfiles() });
    }
    if (action === "save-vendor") {
      const result = saveModelVendor({
        id: typeof body?.id === "string" ? body.id : undefined,
        name: typeof body?.name === "string" ? body.name : "",
        baseUrl: typeof body?.baseUrl === "string" ? body.baseUrl : "",
        modelsPath: typeof body?.modelsPath === "string" ? body.modelsPath : undefined,
        authHeader: typeof body?.authHeader === "string" ? body.authHeader : undefined,
        authPrefix: typeof body?.authPrefix === "string" ? body.authPrefix : undefined,
        apiKey: typeof body?.apiKey === "string" ? body.apiKey : undefined,
        models: Array.isArray(body?.models) ? (body.models as VendorModel[]) : [],
        chatCompletionsPath:
          typeof body?.chatCompletionsPath === "string" ? body.chatCompletionsPath : undefined,
        imageGenerationPath:
          typeof body?.imageGenerationPath === "string" ? body.imageGenerationPath : undefined,
        videoAdapter:
          body?.videoAdapter && typeof body.videoAdapter === "object"
            ? (body.videoAdapter as Partial<VideoModelSettings>)
            : undefined,
        testConnection: body?.testConnection === true,
      });
      return NextResponse.json({
        vendor: result,
        vendors: listModelVendors(),
        assignments: getModelAssignments(),
      });
    }
    if (action === "save-vendor-model-catalogs") {
      if (!Array.isArray(body?.catalogs))
        return NextResponse.json({ error: "模型目录格式不正确。" }, { status: 400 });
      const catalogs = body.catalogs.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const value = item as { vendorId?: unknown; models?: unknown };
        if (typeof value.vendorId !== "string" || !Array.isArray(value.models)) return [];
        return [{ vendorId: value.vendorId, models: value.models as VendorModel[] }];
      });
      const result = saveVendorModelCatalogs(catalogs);
      return NextResponse.json(result);
    }
    if (action === "test-vendor") {
      const id = typeof body?.id === "string" ? body.id : "";
      const saved = id ? getVendorCatalogConfig(id) : null;
      const baseUrl = typeof body?.baseUrl === "string" ? body.baseUrl : (saved?.baseUrl ?? "");
      const sameSavedOrigin = (() => {
        try {
          return Boolean(
            saved &&
            new URL(saved.baseUrl).href.replace(/\/$/, "") ===
              new URL(baseUrl).href.replace(/\/$/, ""),
          );
        } catch {
          return false;
        }
      })();
      const apiKey =
        typeof body?.apiKey === "string" && body.apiKey.trim()
          ? body.apiKey.trim()
          : sameSavedOrigin
            ? (saved?.apiKey ?? "")
            : "";
      if (!apiKey)
        return NextResponse.json(
          { error: "请填写 API Key，连接测试会读取模型列表以验证鉴权。" },
          { status: 400 },
        );
      return NextResponse.json(
        await testModelVendor({
          baseUrl,
          apiKey,
          modelsPath: typeof body?.modelsPath === "string" ? body.modelsPath : saved?.modelsPath,
          authHeader: typeof body?.authHeader === "string" ? body.authHeader : saved?.authHeader,
          authPrefix: typeof body?.authPrefix === "string" ? body.authPrefix : saved?.authPrefix,
        }),
      );
    }
    if (
      action === "test-vendor-model" &&
      (kind === "text" || kind === "image" || kind === "video")
    ) {
      const vendorId = typeof body?.vendorId === "string" ? body.vendorId : "";
      const modelId = typeof body?.modelId === "string" ? body.modelId : "";
      if (kind === "video") {
        const config = getDirectVideoModelConfig();
        if (!config || config.vendorId !== vendorId || config.model !== modelId)
          return NextResponse.json(
            { error: "视频模型尚未分配；请到模型厂商模块选择该模型。" },
            { status: 409 },
          );
        return NextResponse.json({
          ok: true,
          message: "视频模型已匹配厂商凭据与异步任务映射。为避免测试产生费用，未提交生成任务。",
        });
      }
      const profile = getVendorModelProfile(vendorId, modelId, kind);
      if (!profile)
        return NextResponse.json(
          {
            error: "尚未配置或分配该用途的模型，请先到模型厂商模块选择厂商模型。",
            code: "MODEL_NOT_ASSIGNED",
            kind,
          },
          { status: 409 },
        );
      if (kind === "image") {
        const vendor = getVendorCatalogConfig(vendorId);
        if (!vendor)
          return NextResponse.json(
            { error: "厂商连接不可用，请重新保存厂商配置。", code: "MODEL_NOT_ASSIGNED", kind },
            { status: 409 },
          );
        const result = await testModelVendor(vendor);
        return NextResponse.json({
          ...result,
          message: "厂商鉴权与模型目录可用；为避免扣费，未提交图像生成任务。",
        });
      }
      const result = await testModelProfile({
        kind,
        apiKey: profile.apiKey,
        baseUrl: profile.baseUrl,
        model: profile.model,
        authHeader: profile.authHeader,
        authPrefix: profile.authPrefix,
        endpointPath: kind === "text" ? profile.chatCompletionsPath : profile.imageGenerationPath,
      });
      return NextResponse.json(result);
    }
    if (action === "delete-vendor" && typeof body?.id === "string") {
      deleteModelVendor(body.id);
      return NextResponse.json({ vendors: listModelVendors(), assignments: getModelAssignments() });
    }
    if (action === "assign-model" && (kind === "text" || kind === "image" || kind === "video")) {
      if (typeof body?.vendorId !== "string" || typeof body?.modelId !== "string")
        return NextResponse.json({ error: "请先选择厂商和模型。" }, { status: 400 });
      assignVendorModel(kind as VendorModelKind, body.vendorId, body.modelId);
      return NextResponse.json({ assignments: getModelAssignments() });
    }
    if (action === "fetch-vendor-models") {
      const id = typeof body?.id === "string" ? body.id : "";
      const saved = id ? getVendorCatalogConfig(id) : null;
      const baseUrl = typeof body?.baseUrl === "string" ? body.baseUrl : (saved?.baseUrl ?? "");
      const sameSavedOrigin = (() => {
        try {
          return Boolean(
            saved &&
            new URL(saved.baseUrl).href.replace(/\/$/, "") ===
              new URL(baseUrl).href.replace(/\/$/, ""),
          );
        } catch {
          return false;
        }
      })();
      const apiKey =
        typeof body?.apiKey === "string" && body.apiKey.trim()
          ? body.apiKey.trim()
          : sameSavedOrigin
            ? (saved?.apiKey ?? "")
            : "";
      if (!apiKey)
        return NextResponse.json(
          { error: "请填写 API Key；如复用保存的 Key，服务地址需与该厂商配置一致。" },
          { status: 400 },
        );
      const modelsPath =
        typeof body?.modelsPath === "string"
          ? body.modelsPath
          : (saved?.modelsPath ?? "/v1/models");
      const authHeader =
        typeof body?.authHeader === "string"
          ? body.authHeader
          : (saved?.authHeader ?? "Authorization");
      const authPrefix =
        typeof body?.authPrefix === "string" ? body.authPrefix : (saved?.authPrefix ?? "Bearer ");
      const models = await fetchModelVendorCatalog(
        baseUrl,
        apiKey,
        authHeader,
        authPrefix,
        modelsPath,
      );
      return NextResponse.json({ models });
    }
    if (action === "test-video") {
      const settings = getVideoProviderSettings();
      const baseUrl =
        typeof body?.baseUrl === "string"
          ? body.baseUrl.replace(/\/+$/, "")
          : settings.baseUrl.replace(/\/$/, "");
      let parsed: URL;
      try {
        parsed = new URL(baseUrl);
      } catch {
        return NextResponse.json({ error: "请输入有效的 ComfyUI 地址。" }, { status: 400 });
      }
      if (!["http:", "https:"].includes(parsed.protocol))
        return NextResponse.json({ error: "ComfyUI 地址只支持 HTTP 或 HTTPS。" }, { status: 400 });
      if (parsed.username || parsed.password || parsed.search || parsed.hash)
        return NextResponse.json(
          { error: "ComfyUI 地址中不能嵌入用户名、密码、查询参数或片段。" },
          { status: 400 },
        );
      const url = `${baseUrl}/system_stats`;
      const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!response.ok)
        return NextResponse.json({ error: `ComfyUI 返回 ${response.status}` }, { status: 502 });
      return NextResponse.json({ ok: true, message: "ComfyUI 可访问；此测试不会提交生成任务。" });
    }
    if (action === "test-video-model") {
      const baseUrl = typeof body?.baseUrl === "string" ? body.baseUrl : "";
      return NextResponse.json(await testVideoModelEndpoint(baseUrl));
    }
    if (action === "list-video-models") {
      const baseUrl = typeof body?.baseUrl === "string" ? body.baseUrl : "";
      const apiKey =
        typeof body?.apiKey === "string" && body.apiKey.trim()
          ? body.apiKey.trim()
          : getSavedVideoModelApiKey(baseUrl);
      if (!apiKey)
        return NextResponse.json(
          { error: "请填写 API Key；如要复用已保存密钥，服务地址需与已保存配置一致。" },
          { status: 400 },
        );
      const authHeader = typeof body?.authHeader === "string" ? body.authHeader : "Authorization";
      const authPrefix = typeof body?.authPrefix === "string" ? body.authPrefix : "Bearer ";
      const modelsPath = typeof body?.modelsPath === "string" ? body.modelsPath : "/v1/models";
      const models = await fetchVideoModelCatalog(
        baseUrl,
        apiKey,
        authHeader,
        authPrefix,
        modelsPath,
      );
      return NextResponse.json({ models });
    }
    if (action === "save-video-model") {
      const result = saveVideoModelSettings(
        body as Omit<VideoModelSettings, "hasApiKey"> & { apiKey?: string },
      );
      return NextResponse.json({ videoModel: result });
    }
    return NextResponse.json({ error: "不支持的设置操作。" }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "设置操作失败";
    recordErrorLog({
      module: "模型设置",
      action: typeof action === "string" ? action : "unknown",
      error: message,
    });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const body = (await request.json().catch(() => null)) as VideoProviderSettings | null;
  if (!body || typeof body.baseUrl !== "string" || typeof body.workflowJson !== "string") {
    return NextResponse.json({ error: "视频工作流配置不完整。" }, { status: 400 });
  }
  try {
    return NextResponse.json({ video: saveVideoProviderSettings(body) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "视频配置保存失败";
    recordErrorLog({ module: "ComfyUI 设置", action: "save-video-provider", error: message });
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
