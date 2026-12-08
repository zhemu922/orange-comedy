import { requirePermission } from "@/lib/access-auth";
import { assertWithinBudget, estimateVideoSeconds } from "@/lib/cost-ledger";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/database";
import { parseVideoRenderInput } from "@/lib/request-validation";
import { queueVideoGeneration } from "@/server/projects/video-generation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = requirePermission(request, "generate");
  if ("response" in auth) return auth.response;
  const parsed = parseVideoRenderInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;

  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const scope = project.shots.filter(
    (shot) => !parsed.data.episodeId || shot.episodeId === parsed.data.episodeId,
  );
  const selected = parsed.data.shotIds ? new Set(parsed.data.shotIds) : null;
  const shots = scope.filter((shot) => !selected || selected.has(shot.id));
  const billedSeconds = estimateVideoSeconds(shots);

  const budget = assertWithinBudget(auth.user, {
    category: "video",
    quantity: billedSeconds,
    projectId: id,
    note: "视频渲染预检",
  });
  if (!budget.ok) {
    return NextResponse.json({ error: budget.error, code: budget.code }, { status: 402 });
  }

  const result = queueVideoGeneration(id, parsed.data, {
    billedUserId: auth.user.id,
    billedSeconds,
  });
  return NextResponse.json(result.body, { status: result.status });
}
