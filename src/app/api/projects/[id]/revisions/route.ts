import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject, listAssetRevisions, restoreAssetRevision } from "@/lib/database";
import type { AssetRevisionType } from "@/lib/types";

export const runtime = "nodejs";

const revisionTypes = new Set<AssetRevisionType>(["episode", "character", "shot"]);

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id: projectId } = await context.params;
  if (!getProject(projectId)) return NextResponse.json({ error: "项目不存在。" }, { status: 404 });
  const params = new URL(request.url).searchParams;
  const type = params.get("type") as AssetRevisionType | null;
  const assetId = params.get("assetId")?.trim();
  if (!type || !revisionTypes.has(type) || !assetId || assetId.length > 100)
    return NextResponse.json({ error: "版本记录查询条件无效。" }, { status: 400 });
  return NextResponse.json({ revisions: listAssetRevisions(projectId, type, assetId) });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id: projectId } = await context.params;
  if (!getProject(projectId)) return NextResponse.json({ error: "项目不存在。" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as { revisionId?: unknown } | null;
  const revisionId = typeof body?.revisionId === "string" ? body.revisionId : "";
  if (!revisionId || revisionId.length > 100)
    return NextResponse.json({ error: "版本编号无效。" }, { status: 400 });
  const restored = restoreAssetRevision(projectId, revisionId);
  if (!restored)
    return NextResponse.json({ error: "该版本不存在，或对应内容已不在项目中。" }, { status: 404 });
  return NextResponse.json({
    ok: true,
    assetType: restored.assetType,
    assetId: restored.assetId,
    message: "已恢复该历史内容。恢复前的当前版本也已自动留档。",
  });
}
