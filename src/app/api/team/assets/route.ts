import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access-auth";
import { parseTeamAssetCreateInput } from "@/lib/request-validation";
import { publishTeamAsset, removeTeamAsset } from "@/server/team/team-service";
import { listTeamAssets } from "@/lib/database-team";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requirePermission(request, "read");
  if ("response" in auth) return auth.response;
  return NextResponse.json({ assets: listTeamAssets() });
}

export async function POST(request: Request) {
  const auth = requirePermission(request, "edit");
  if ("response" in auth) return auth.response;
  const parsed = parseTeamAssetCreateInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = publishTeamAsset(auth.user, parsed.data);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ asset: result.asset }, { status: result.status });
}

export async function DELETE(request: Request) {
  const auth = requirePermission(request, "edit");
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (!body || typeof body.id !== "string") {
    return NextResponse.json({ error: "请提供资产编号。" }, { status: 400 });
  }
  const result = removeTeamAsset(auth.user, body.id);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
