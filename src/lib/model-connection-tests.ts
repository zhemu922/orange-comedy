import "server-only";

import type { ModelKind, VendorModel, VendorModelKind } from "./types";
import { resolveModelEndpoint } from "./model-settings-store";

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
