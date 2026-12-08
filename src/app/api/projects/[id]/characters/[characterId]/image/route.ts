import { requirePermission } from "@/lib/access-auth";
import { assertWithinBudget } from "@/lib/cost-ledger";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/database";
import { queueAssetImageJob } from "@/lib/media-jobs";
import { getModelProfile } from "@/lib/model-settings";
import { wakePersistentTaskQueue } from "@/lib/task-queue";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const auth = requirePermission(request, "generate");
  if ("response" in auth) return auth.response;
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

  const budget = assertWithinBudget(auth.user, {
    category: "image",
    quantity: 1,
    projectId: id,
    note: "角色参考图预检",
  });
  if (!budget.ok) {
    return NextResponse.json({ error: budget.error, code: budget.code }, { status: 402 });
  }

  const jobId = queueAssetImageJob({
    projectId: id,
    kind: "character_image",
    assetId: characterId,
    message: `排队生成角色参考图：${character.name}`,
    billedUserId: auth.user.id,
  });
  wakePersistentTaskQueue();
  return NextResponse.json({ jobId }, { status: 202 });
}
