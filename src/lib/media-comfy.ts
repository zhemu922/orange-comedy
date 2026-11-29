import "server-only";

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { safeMediaPath } from "./database";
import { getVideoProviderSettings } from "./model-settings";
import { sleep } from "./async-utils";
import type { ShotRecord } from "./types";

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
