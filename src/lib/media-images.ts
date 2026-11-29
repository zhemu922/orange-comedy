import "server-only";

import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { safeMediaPath } from "./database";
import { getModelProfile, resolveModelEndpoint } from "./model-settings";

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
