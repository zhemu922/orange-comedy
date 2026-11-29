import "server-only";

import { promisify } from "node:util";
import { execFile as execFileCallback } from "node:child_process";
import { randomUUID } from "node:crypto";
import { safeMediaPath } from "./database";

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
