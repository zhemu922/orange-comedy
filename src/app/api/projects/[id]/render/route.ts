import { requirePermission } from "@/lib/access-auth";
import { assertWithinBudget, chargeEstimatedCost } from "@/lib/cost-ledger";
import { NextResponse } from "next/server";
import { parseVideoRenderInput } from "@/lib/request-validation";
import { queueVideoGeneration } from "@/server/projects/video-generation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = requirePermission(request, "generate");
  if ("response" in auth) return auth.response;
  const parsed = parseVideoRenderInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;

  const shotCount = parsed.data.shotIds?.length ?? 1;
  const budget = assertWithinBudget(auth.user, {
    category: "video",
    quantity: Math.max(shotCount, 1) * 5,
    projectId: id,
    note: "视频渲染预估",
  });
  if (!budget.ok) {
    return NextResponse.json({ error: budget.error, code: budget.code }, { status: 402 });
  }

  const result = queueVideoGeneration(id, parsed.data);
  if (result.status < 300 && result.body.jobId) {
    chargeEstimatedCost(auth.user, {
      category: "video",
      quantity: Math.max(shotCount, 1) * 5,
      projectId: id,
      jobId: result.body.jobId,
      note: "视频渲染预估入账",
    });
  }
  return NextResponse.json(result.body, { status: result.status });
}
