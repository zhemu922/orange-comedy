import { after, NextResponse } from "next/server";
import { createJob, getProject, setJobProgress, updateProject, updateShotMedia } from "@/lib/database";
import { assembleFinalVideo, comfyVideoConfigured, ffmpegAvailable, renderShotWithComfyUI, renderShotWithVideoModel, videoModelConfigured } from "@/lib/media";
import { getDirectVideoModelConfig } from "@/lib/model-settings";
import { runRenderJob } from "@/lib/pipeline";

export const runtime = "nodejs";
export const maxDuration = 900;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => ({})) as { provider?: unknown; shotIds?: unknown };
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  if (!project.shots.length) return NextResponse.json({ error: "请先生成剧本和分镜" }, { status: 409 });
  const requestedIds = Array.isArray(body.shotIds) ? body.shotIds : null;
  if (requestedIds && (requestedIds.length === 0 || requestedIds.length > project.shots.length || requestedIds.some((shotId) => typeof shotId !== "string"))) {
    return NextResponse.json({ error: "镜头选择无效，请刷新后重试。" }, { status: 400 });
  }
  const selectedIds = requestedIds ? new Set(requestedIds as string[]) : null;
  if (selectedIds && selectedIds.size !== requestedIds?.length) return NextResponse.json({ error: "镜头列表包含重复项。" }, { status: 400 });
  if (selectedIds && [...selectedIds].some((shotId) => !project.shots.some((shot) => shot.id === shotId))) return NextResponse.json({ error: "选择的镜头不属于当前项目。" }, { status: 400 });
  const shotsToRender = selectedIds ? project.shots.filter((shot) => selectedIds.has(shot.id)) : project.shots;
  const provider = body.provider === "video-model" || body.provider === "comfyui"
    ? body.provider
    : comfyVideoConfigured() ? "comfyui" : "video-model";
  if (provider === "comfyui" && !comfyVideoConfigured()) return NextResponse.json({ error: "请先在「模型与工具 → 视频渲染 → ComfyUI」配置并启用工作流。" }, { status: 409 });
  if (provider === "video-model" && !videoModelConfigured()) return NextResponse.json({ error: "尚未分配视频模型，已为你跳转到模型厂商配置。", code: "MODEL_NOT_ASSIGNED", kind: "video" }, { status: 409 });
  const providerLabel = provider === "comfyui" ? "ComfyUI" : getDirectVideoModelConfig()?.name ?? "视频模型";
  const job = createJob(id, "video_render");
  updateProject(id, { status: "generating" });
  setJobProgress(job.id, { status: "queued", stage: "queued", progress: 0, message: `准备使用 ${providerLabel} 渲染 ${shotsToRender.length} 个镜头`, provider: providerLabel });
  after(() => runRenderJob(id, job.id, async (onProgress) => {
    for (let index = 0; index < shotsToRender.length; index += 1) {
      const shot = shotsToRender[index];
      onProgress(`正在生成第 ${index + 1}/${shotsToRender.length} 个镜头：${shot.sceneTitle}`);
      const path = provider === "comfyui"
        ? await renderShotWithComfyUI(shot, onProgress)
        : await renderShotWithVideoModel(shot, project.aspectRatio, onProgress);
      updateShotMedia(shot.id, "video", path);
      setJobProgress(job.id, { status: "running", stage: "rendering", progress: Math.floor(((index + 1) / shotsToRender.length) * 95), message: `已生成 ${index + 1}/${shotsToRender.length} 个镜头`, toolName: provider === "comfyui" ? "comfyui.view" : "video_model.download", provider: providerLabel });
    }
    if (await ffmpegAvailable()) {
      const latestProject = getProject(id);
      const latestShots = latestProject?.shots ?? [];
      const paths = latestShots.map((shot) => shot.videoPath).filter((path): path is string => Boolean(path));
      if (latestShots.length && paths.length === latestShots.length) {
        onProgress("镜头素材齐备，FFmpeg 正在合成为单个成片文件", "ffmpeg.concat", "FFmpeg");
        const finalVideoPath = await assembleFinalVideo(paths, project.aspectRatio);
        updateProject(id, { finalVideoPath });
      } else {
        onProgress("所选视频片段已保存在本地；完整镜头齐备后可生成整片。", "video_model.local_save", providerLabel);
      }
    } else {
      onProgress("所选视频片段已保存在本地；当前环境没有找到 FFmpeg，因此暂未合成为单个 MP4。", "video_model.local_save", providerLabel);
    }
  }, providerLabel));
  return NextResponse.json({ jobId: job.id, shotCount: shotsToRender.length }, { status: 202 });
}
