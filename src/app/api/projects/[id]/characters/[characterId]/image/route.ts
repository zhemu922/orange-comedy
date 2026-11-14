import { NextResponse } from "next/server";
import { createJob, getProject, setJobProgress, updateCharacterImage } from "@/lib/database";
import { generateImage } from "@/lib/media";
import { getModelProfile } from "@/lib/model-settings";
import { recordErrorLog } from "@/lib/error-logs";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ id: string; characterId: string }> }) {
  const { id, characterId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const character = project.characters.find((item) => item.id === characterId);
  if (!character) return NextResponse.json({ error: "角色不存在" }, { status: 404 });
  const model = getModelProfile("image");
  if (!model?.apiKey || !model.model) return NextResponse.json({ error: "尚未分配图像模型，已为你跳转到模型厂商配置。", code: "MODEL_NOT_ASSIGNED", kind: "image" }, { status: 409 });
  const job = createJob(id, "character_image");
  setJobProgress(job.id, { status: "queued", stage: "queued", progress: 0, message: `准备生成角色参考图：${character.name}` });
  void (async () => {
    try {
      setJobProgress(job.id, { status: "running", stage: "character_image", progress: 10, message: `请求生成角色参考图：${character.name}`, agentName: "角色视觉制作工具", toolName: "images.generations", provider: `${model.name} · ${model.model}` });
      const imagePath = await generateImage(`${character.turnaroundPrompt}\n角色：${character.visualDescription}\n服装：${character.costume}\n负向约束：${character.negativePrompt}\n统一画风：${project.storyBible?.visualContract ?? project.visualStyle}`);
      updateCharacterImage(characterId, imagePath);
      setJobProgress(job.id, { status: "completed", stage: "completed", progress: 100, message: `角色参考图已保存：${character.name}`, agentName: "角色视觉制作工具", toolName: "sqlite.persist_character_image", provider: "SQLite 本地项目库", detail: imagePath });
    } catch (error) {
      const message = error instanceof Error ? error.message : "角色图生成失败";
      recordErrorLog({ module: "图片生成", action: "character-image", error: message });
      setJobProgress(job.id, { status: "failed", stage: "failed", progress: 100, message, error: message, agentName: "角色视觉制作工具", toolName: "images.generations", provider: `${model.name} · ${model.model}` });
    }
  })();
  return NextResponse.json({ jobId: job.id }, { status: 202 });
}
