import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access-auth";
import { parseTeamMemberCreateInput, parseTeamMemberPatchInput } from "@/lib/request-validation";
import { deactivateMember, inviteMember, patchMember } from "@/server/team/team-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = requirePermission(request, "manage_team");
  if ("response" in auth) return auth.response;
  const parsed = parseTeamMemberCreateInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = inviteMember(auth.user, parsed.data);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ member: result.member }, { status: result.status });
}

export async function PATCH(request: Request) {
  const auth = requirePermission(request, "read");
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null);
  const parsed = parseTeamMemberPatchInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = patchMember(auth.user, parsed.data.userId, parsed.data.patch);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ member: result.member }, { status: result.status });
}

export async function DELETE(request: Request) {
  const auth = requirePermission(request, "manage_team");
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as {
    userId?: unknown;
    transferToUserId?: unknown;
  } | null;
  if (!body || typeof body.userId !== "string") {
    return NextResponse.json({ error: "请提供要移除的成员。" }, { status: 400 });
  }
  const transferToUserId =
    typeof body.transferToUserId === "string" ? body.transferToUserId : undefined;
  const result = deactivateMember(auth.user, body.userId, transferToUserId);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    ok: true,
    transferredTo: result.transferredTo,
  });
}
