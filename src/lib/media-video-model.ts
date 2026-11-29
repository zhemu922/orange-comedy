import "server-only";

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { safeMediaPath } from "./database";
import { getDirectVideoModelConfig, resolveModelEndpoint } from "./model-settings";
import { sleep } from "./async-utils";
import type { ShotRecord } from "./types";

function readPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, value);
}

function writePayloadPath(target: Record<string, unknown>, path: string, value: unknown) {
  const segments = path.split(".");
  if (segments.some((segment) => ["__proto__", "prototype", "constructor"].includes(segment)))
    throw new Error("视频请求字段路径无效。");
  let current = target;
  for (const segment of segments.slice(0, -1)) {
    const existing = current[segment];
    if (
      existing !== undefined &&
      (!existing || typeof existing !== "object" || Array.isArray(existing))
    )
      throw new Error(`视频请求字段路径发生冲突：${path}`);
    current[segment] = existing ?? {};
    current = current[segment] as Record<string, unknown>;
  }
  current[segments[segments.length - 1]] = value;
}

async function downloadModelVideo(
  urlValue: string,
  baseUrl: string,
  shotId: string,
  auth?: { header: string; value: string },
): Promise<string> {
  let url = new URL(urlValue, `${baseUrl.replace(/\/+$/, "")}/`);
  if (!["http:", "https:"].includes(url.protocol))
    throw new Error("视频模型返回了不支持的视频地址。");
  const serviceOrigin = new URL(baseUrl).origin;
  let response: Response | undefined;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const headers =
      auth && url.origin === serviceOrigin ? { [auth.header]: auth.value } : undefined;
    response = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(120_000),
      redirect: "manual",
    });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get("location");
    if (!location || redirects === 3) throw new Error("下载视频结果时遇到无效或过多的跳转。");
    url = new URL(location, url);
    if (!["http:", "https:"].includes(url.protocol))
      throw new Error("视频模型跳转到了不支持的视频地址。");
  }
  if (!response) throw new Error("无法下载视频模型结果。");
  if (!response.ok) throw new Error(`无法下载视频模型结果（HTTP ${response.status}）。`);
  const length = Number(response.headers.get("content-length") || 0);
  if (length > 500 * 1024 * 1024) throw new Error("视频模型结果超过 500MB 限制。");
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 500 * 1024 * 1024)
    throw new Error("视频模型返回了空文件或超过 500MB 限制的文件。");
  const responseType = response.headers.get("content-type") || "";
  const urlExt = extname(url.pathname).toLowerCase();
  const extension = [".mp4", ".mov", ".webm", ".gif"].includes(urlExt)
    ? urlExt.slice(1)
    : responseType.includes("webm")
      ? "webm"
      : responseType.includes("quicktime")
        ? "mov"
        : "mp4";
  const relativePath = `generated/videos/${shotId}-${randomUUID()}.${extension}`;
  await writeFile(safeMediaPath(relativePath), bytes);
  return relativePath;
}

export function videoModelConfigured() {
  return Boolean(getDirectVideoModelConfig());
}

export async function renderShotWithVideoModel(
  shot: ShotRecord,
  aspectRatio: string,
  onProgress?: (message: string) => void,
): Promise<string> {
  const settings = getDirectVideoModelConfig();
  if (!settings) throw new Error("尚未配置直连视频模型。");
  const headers = {
    "Content-Type": "application/json",
    [settings.authHeader]: `${settings.authPrefix}${settings.apiKey}`,
  };
  const payload: Record<string, unknown> = {};
  const add = (field: string, value: unknown) => {
    if (field) writePayloadPath(payload, field, value);
  };
  add(settings.modelField, settings.model);
  add(settings.promptField, shot.videoPrompt || shot.imagePrompt);
  add(settings.durationField, shot.duration);
  add(settings.aspectRatioField, aspectRatio);
  if (settings.imageField && shot.imagePath) {
    const reference = await readFile(safeMediaPath(shot.imagePath));
    if (reference.byteLength > 12 * 1024 * 1024)
      throw new Error("参考图超过 12MB 限制，无法作为内嵌图片提交。");
    const ext = extname(shot.imagePath).toLowerCase();
    const mimeType =
      ext === ".jpg" || ext === ".jpeg"
        ? "image/jpeg"
        : ext === ".webp"
          ? "image/webp"
          : "image/png";
    add(settings.imageField, `data:${mimeType};base64,${reference.toString("base64")}`);
  }
  const root = settings.baseUrl.replace(/\/$/, "");
  const submitUrl = resolveModelEndpoint(root, settings.submitPath);
  if (submitUrl.origin !== new URL(root).origin)
    throw new Error("提交路径必须属于已配置的视频模型服务地址。");
  const submitted = await fetch(submitUrl, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(60_000),
    redirect: "error",
  });
  if (!submitted.ok) {
    const detail = (await submitted.text()).replace(settings.apiKey, "[redacted]").slice(0, 400);
    throw new Error(`视频模型提交失败（HTTP ${submitted.status}）：${detail}`);
  }
  const submission = (await submitted.json()) as unknown;
  const immediateOutput = settings.videoUrlPath
    ? readPath(submission, settings.videoUrlPath)
    : undefined;
  if (typeof immediateOutput === "string" && immediateOutput) {
    return downloadModelVideo(immediateOutput, root, shot.id, {
      header: settings.authHeader,
      value: `${settings.authPrefix}${settings.apiKey}`,
    });
  }
  const taskId = readPath(submission, settings.taskIdPath);
  if (typeof taskId !== "string" && typeof taskId !== "number")
    throw new Error(`提交成功，但响应中找不到任务 ID（${settings.taskIdPath}）。`);
  const task = encodeURIComponent(String(taskId));
  const statusPath = settings.statusPath.replace("{taskId}", task);
  const statusUrl = resolveModelEndpoint(root, statusPath);
  if (statusUrl.origin !== new URL(root).origin)
    throw new Error("任务查询路径必须属于已配置的视频模型服务地址。");
  const success = new Set(
    settings.successStatuses
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
  const failure = new Set(
    settings.failureStatuses
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
  const started = Date.now();
  const timeoutMs = settings.timeoutSeconds * 1000;
  while (Date.now() - started < timeoutMs) {
    await sleep(2500);
    onProgress?.(`视频模型任务 ${String(taskId)} 正在生成镜头…`);
    const response = await fetch(statusUrl, {
      headers: { [settings.authHeader]: `${settings.authPrefix}${settings.apiKey}` },
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        const detail = (await response.text()).replace(settings.apiKey, "[redacted]").slice(0, 300);
        throw new Error(`视频模型状态查询失败（HTTP ${response.status}）：${detail}`);
      }
      continue;
    }
    const result = (await response.json()) as unknown;
    const state = String(readPath(result, settings.statusField) ?? "").toLowerCase();
    if (failure.has(state)) {
      const detail = settings.errorPath ? readPath(result, settings.errorPath) : undefined;
      throw new Error(
        typeof detail === "string"
          ? `视频模型生成失败：${detail.slice(0, 400)}`
          : `视频模型任务失败（${state || "unknown"}）。`,
      );
    }
    if (success.has(state)) {
      const output = readPath(result, settings.videoUrlPath);
      if (typeof output !== "string" || !output)
        throw new Error(`生成任务已完成，但响应中找不到视频地址（${settings.videoUrlPath}）。`);
      return downloadModelVideo(output, root, shot.id, {
        header: settings.authHeader,
        value: `${settings.authPrefix}${settings.apiKey}`,
      });
    }
  }
  throw new Error(`视频模型生成超时（${settings.timeoutSeconds} 秒）。`);
}
