import { NextResponse } from "next/server";
import { createJob, getProject, setJobProgress, updateShotMedia } from "@/lib/database";
import { generateImage } from "@/lib/media";
import { getModelProfile } from "@/lib/model-settings";
import { recordErrorLog } from "@/lib/error-logs";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string; shotId: string }> }) {
  const { id, shotId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const shot = project.shots.find((item) => item.id === shotId);
  if (!shot) return NextResponse.json({ error: "镜头不存在" }, { status: 404 });
  const model = getModelProfile("image");
  if (!model?.apiKey || !model.model) return NextResponse.json({ error: "尚未分配图像模型，已为你跳转到模型厂商配置。", code: "MODEL_NOT_ASSIGNED", kind: "image" }, { status: 409 });
  const job = createJob(id, "shot_image");
  setJobProgress(job.id, { status: "queued", stage: "queued", progress: 0, message: `准备生成分镜关键帧：${shot.sceneTitle}` });
  void (async () => {
    try {
      setJobProgress(job.id, { status: "running", stage: "shot_image", progress: 10, message: `请求生成分镜关键帧：${shot.sceneTitle}`, agentName: "分镜关键帧工具", toolName: "images.generations", provider: `${model.name} · ${model.model}` });
      const imagePath = await generateImage(`${shot.imagePrompt}\n统一画风：${project.storyBible?.visualContract ?? project.visualStyle}`);
      updateShotMedia(shotId, "image", imagePath);
      setJobProgress(job.id, { status: "completed", stage: "completed", progress: 100, message: `分镜关键帧已保存：${shot.sceneTitle}`, agentName: "分镜关键帧工具", toolName: "sqlite.persist_shot_image", provider: "SQLite 本地项目库", detail: imagePath });
    } catch (error) {
      const message = error instanceof Error ? error.message : "分镜图生成失败";
      recordErrorLog({ module: "图片生成", action: "shot-image", error: message });
      setJobProgress(job.id, { status: "failed", stage: "failed", progress: 100, message, error: message, agentName: "分镜关键帧工具", toolName: "images.generations", provider: `${model.name} · ${model.model}` });
    }
  })();
  return NextResponse.json({ jobId: job.id }, { status: 202 });
}
