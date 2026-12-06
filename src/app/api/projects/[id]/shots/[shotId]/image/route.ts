import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/database";
import { queueAssetImageJob } from "@/lib/media-jobs";
import { getModelProfile } from "@/lib/model-settings";
import { wakePersistentTaskQueue } from "@/lib/task-queue";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; shotId: string }> },
) {
  const authResponse = authorizeApiRequest(_request);
  if (authResponse) return authResponse;
  const { id, shotId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const shot = project.shots.find((item) => item.id === shotId);
  if (!shot) return NextResponse.json({ error: "镜头不存在" }, { status: 404 });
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
  const jobId = queueAssetImageJob({
    projectId: id,
    kind: "shot_image",
    assetId: shotId,
    message: `排队生成分镜关键帧：${shot.sceneTitle}`,
  });
  wakePersistentTaskQueue();
  return NextResponse.json({ jobId }, { status: 202 });
}
