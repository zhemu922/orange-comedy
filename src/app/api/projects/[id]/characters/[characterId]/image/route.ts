import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject, setJobProgress } from "@/lib/database";
import { queueImageJob } from "@/lib/media-jobs";
import { wakePersistentTaskQueue } from "@/lib/task-queue";
import { getModelProfile } from "@/lib/model-settings";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const authResponse = authorizeApiRequest(_request);
  if (authResponse) return authResponse;
  const { id, characterId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const character = project.characters.find((item) => item.id === characterId);
  if (!character) return NextResponse.json({ error: "角色不存在" }, { status: 404 });
  const model = getModelProfile("image");
  if (!model?.apiKey || !model.model)
    return NextResponse.json(
      {
        error: "尚未分配图像模型，已为你跳转到模型厂商配置。",
        code: "MODEL_NOT_ASSIGNED",
        kind: "image",
      },
      { status: 409 },
    );
  const jobId = queueImageJob(id, "character_image", characterId);
  setJobProgress(jobId, {
    status: "queued",
    stage: "queued",
    progress: 0,
    message: `排队生成角色参考图：${character.name}`,
    toolName: "sqlite.enqueue_media_job",
    provider: "SQLite 持久化任务队列",
  });
  wakePersistentTaskQueue();
  return NextResponse.json({ jobId }, { status: 202 });
}
