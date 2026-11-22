import "server-only";

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";
import { execFile as execFileCallback } from "node:child_process";
import { safeMediaPath } from "./database";
import {
  getDirectVideoModelConfig,
  getModelProfile,
  getVideoProviderSettings,
  resolveModelEndpoint,
} from "./model-settings";
import { sleep } from "./pipeline";
import type { ShotRecord } from "./types";

const execFile = promisify(execFileCallback);
const ffmpegExecutable = () => process.env.FFMPEG_PATH || "ffmpeg";

export async function ffmpegAvailable(): Promise<boolean> {
  try {
    await execFile(ffmpegExecutable(), ["-version"], { timeout: 5_000, maxBuffer: 256 * 1024 });
    return true;
  } catch {
    return false;
  }
}

async function saveImageResponse(response: Response): Promise<string> {
  if (!response.ok) {
    const profile = getModelProfile("image");
    const detail = (await response.text())
      .replace(profile?.apiKey || "\u0000", "[redacted]")
      .slice(0, 400);
    throw new Error(`图片服务返回 ${response.status}: ${detail}`);
  }
  const payload = (await response.json()) as { data?: Array<{ b64_json?: string; url?: string }> };
  const image = payload.data?.[0];
  if (!image) throw new Error("图片服务未返回图片");
  let bytes: Buffer;
  let extension = "png";
  if (image.b64_json) bytes = Buffer.from(image.b64_json, "base64");
  else if (image.url) {
    const remote = await fetch(image.url, { signal: AbortSignal.timeout(60_000) });
    if (!remote.ok) throw new Error("无法获取图片服务返回的图片链接");
    const contentType = remote.headers.get("content-type") || "image/png";
    extension = contentType.includes("jpeg")
      ? "jpg"
      : contentType.includes("webp")
        ? "webp"
        : "png";
    bytes = Buffer.from(await remote.arrayBuffer());
  } else throw new Error("图片服务没有返回可读取的图片数据");
  if (bytes.byteLength > 25 * 1024 * 1024) throw new Error("图片文件超过 25MB 限制");
  const relativePath = `generated/images/${randomUUID()}.${extension}`;
  await writeFile(safeMediaPath(relativePath), bytes);
  return relativePath;
}

export function imageProviderConfigured() {
  const profile = getModelProfile("image");
  return Boolean(profile?.apiKey && profile.model);
}

export async function generateImage(
  prompt: string,
  referenceImagePath?: string | null,
): Promise<string> {
  const profile = getModelProfile("image");
  if (!profile?.apiKey || !profile.model) throw new Error("尚未配置图片生成模型");
  const fullPrompt = referenceImagePath
    ? `${prompt}\n严格遵循参考图中的角色外观，保持发型、脸型、服装、年龄和颜色一致。不要添加文字或水印。`
    : `${prompt}\n不要添加文字、字幕或水印。`;
  const response = await fetch(
    resolveModelEndpoint(profile.baseUrl, profile.imageGenerationPath || "/images/generations"),
    {
      method: "POST",
      headers: {
        [profile.authHeader || "Authorization"]:
          `${profile.authPrefix ?? "Bearer "}${profile.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: profile.model,
        prompt: fullPrompt,
        size: "1024x1024",
        n: 1,
        response_format: "b64_json",
      }),
      signal: AbortSignal.timeout(120_000),
    },
  );
  return saveImageResponse(response);
}

function setNodeField(
  workflow: Record<string, unknown>,
  nodeId: string | undefined,
  field: string | undefined,
  value: unknown,
) {
  if (!nodeId) return;
  const node = workflow[nodeId] as { inputs?: Record<string, unknown> } | undefined;
  if (!node?.inputs || !field)
    throw new Error(`ComfyUI 节点 ${nodeId} 没有可写入的字段 ${field ?? ""}`);
  node.inputs[field] = value;
}

async function uploadComfyImage(baseUrl: string, imagePath: string): Promise<string> {
  const absolutePath = safeMediaPath(imagePath);
  const bytes = await readFile(absolutePath);
  const name = basename(absolutePath);
  const form = new FormData();
  form.append("image", new Blob([bytes]), name);
  form.append("overwrite", "true");
  const response = await fetch(`${baseUrl}/upload/image`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`ComfyUI 图片上传失败 (${response.status})`);
  const result = (await response.json()) as { name?: string; subfolder?: string };
  return result.subfolder ? `${result.subfolder}/${result.name}` : String(result.name);
}

export function comfyVideoConfigured() {
  const settings = getVideoProviderSettings();
  return Boolean(
    (settings.workflowJson.trim() && settings.promptNodeId) ||
    (process.env.COMFYUI_WORKFLOW_PATH && process.env.COMFYUI_PROMPT_NODE_ID),
  );
}

export function videoModelConfigured() {
  return Boolean(getDirectVideoModelConfig());
}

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

export async function renderShotWithComfyUI(
  shot: ShotRecord,
  onProgress?: (message: string) => void,
): Promise<string> {
  if (!comfyVideoConfigured()) throw new Error("尚未配置 ComfyUI 工作流与提示词节点");
  const settings = getVideoProviderSettings();
  const baseUrl = settings.baseUrl.replace(/\/$/, "");
  let rawWorkflow: Record<string, unknown>;
  if (settings.workflowJson.trim())
    rawWorkflow = JSON.parse(settings.workflowJson) as Record<string, unknown>;
  else {
    const workflowPath = process.env.COMFYUI_WORKFLOW_PATH!;
    const absoluteWorkflowPath = workflowPath.startsWith("/")
      ? workflowPath
      : join(/*turbopackIgnore: true*/ process.cwd(), workflowPath);
    rawWorkflow = JSON.parse(await readFile(absoluteWorkflowPath, "utf8")) as Record<
      string,
      unknown
    >;
  }
  const workflow = structuredClone(rawWorkflow);
  setNodeField(
    workflow,
    settings.promptNodeId || process.env.COMFYUI_PROMPT_NODE_ID,
    settings.promptField || process.env.COMFYUI_PROMPT_FIELD || "text",
    shot.videoPrompt || shot.imagePrompt,
  );
  setNodeField(
    workflow,
    settings.durationNodeId || process.env.COMFYUI_DURATION_NODE_ID,
    settings.durationField || process.env.COMFYUI_DURATION_FIELD || "length",
    shot.duration,
  );
  const imageNodeId = settings.imageNodeId || process.env.COMFYUI_IMAGE_NODE_ID;
  if (imageNodeId && shot.imagePath) {
    const uploaded = await uploadComfyImage(baseUrl, shot.imagePath);
    setNodeField(
      workflow,
      imageNodeId,
      settings.imageField || process.env.COMFYUI_IMAGE_FIELD || "image",
      uploaded,
    );
  }

  const submitted = await fetch(`${baseUrl}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: workflow }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!submitted.ok)
    throw new Error(
      `ComfyUI 提交失败 (${submitted.status}): ${(await submitted.text()).slice(0, 400)}`,
    );
  const { prompt_id: promptId } = (await submitted.json()) as { prompt_id?: string };
  if (!promptId) throw new Error("ComfyUI 未返回 prompt_id");

  const timeoutMs = Math.max(30, Number(settings.timeoutSeconds) || 900) * 1000;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    await sleep(2500);
    const historyResponse = await fetch(`${baseUrl}/history/${encodeURIComponent(promptId)}`, {
      signal: AbortSignal.timeout(20_000),
    });
    if (!historyResponse.ok) continue;
    const history = (await historyResponse.json()) as Record<
      string,
      {
        outputs?: Record<
          string,
          {
            videos?: Array<{ filename?: string; subfolder?: string; type?: string }>;
            gifs?: Array<{ filename?: string; subfolder?: string; type?: string }>;
            images?: Array<{ filename?: string; subfolder?: string; type?: string }>;
          }
        >;
      }
    >;
    const result = history[promptId];
    if (!result?.outputs) {
      onProgress?.("ComfyUI 正在生成镜头视频…");
      continue;
    }
    const output = Object.values(result.outputs).flatMap((node) => [
      ...(node.videos ?? []),
      ...(node.gifs ?? []),
    ])[0];
    if (!output?.filename)
      throw new Error("ComfyUI 任务完成但工作流未输出视频；请检查视频保存节点");
    const view = new URL(`${baseUrl}/view`);
    view.searchParams.set("filename", output.filename);
    if (output.subfolder) view.searchParams.set("subfolder", output.subfolder);
    view.searchParams.set("type", output.type || "output");
    const mediaResponse = await fetch(view, { signal: AbortSignal.timeout(120_000) });
    if (!mediaResponse.ok) throw new Error("ComfyUI 已完成，但无法读取输出视频");
    const ext = extname(output.filename).toLowerCase().replace(".", "") || "mp4";
    if (!["mp4", "mov", "webm", "gif"].includes(ext))
      throw new Error(`不支持的 ComfyUI 视频格式: ${ext}`);
    const relativePath = `generated/videos/${shot.id}-${randomUUID()}.${ext}`;
    await writeFile(safeMediaPath(relativePath), Buffer.from(await mediaResponse.arrayBuffer()));
    return relativePath;
  }
  throw new Error(`ComfyUI 视频生成超时 (${Math.round(timeoutMs / 1000)} 秒)`);
}

export async function assembleFinalVideo(
  videoPaths: string[],
  aspectRatio: string,
): Promise<string> {
  if (!videoPaths.length) throw new Error("没有可合成的视频片段");
  const width = aspectRatio === "16:9" ? 1920 : 1080;
  const height = aspectRatio === "16:9" ? 1080 : 1920;
  const args: string[] = ["-y"];
  for (const path of videoPaths) {
    if (!path.startsWith("generated/videos/")) throw new Error("视频资产路径无效");
    args.push("-i", safeMediaPath(path));
  }
  const chain = videoPaths
    .map(
      (_, index) =>
        `[${index}:v]fps=24,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,setpts=PTS-STARTPTS[v${index}]`,
    )
    .join(";");
  const inputs = videoPaths.map((_, index) => `[v${index}]`).join("");
  args.push(
    "-filter_complex",
    `${chain};${inputs}concat=n=${videoPaths.length}:v=1:a=0[outv]`,
    "-map",
    "[outv]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    "-an",
  );
  const relativePath = `generated/final/${randomUUID()}.mp4`;
  const absolutePath = safeMediaPath(relativePath);
  try {
    await execFile(ffmpegExecutable(), [...args, absolutePath], {
      timeout: 30 * 60 * 1000,
      maxBuffer: 4 * 1024 * 1024,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "FFmpeg 合成失败";
    throw new Error(`视频片段已生成，但成片合成失败：${detail.slice(0, 500)}`);
  }
  return relativePath;
}
