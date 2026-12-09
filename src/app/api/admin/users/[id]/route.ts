import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { setUserActive } from "@/lib/database-auth";
import { parseAdminUserPatchInput } from "@/lib/request-validation";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "owner") {
    return NextResponse.json({ error: "仅超管可管理用户。" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!id?.trim()) return NextResponse.json({ error: "缺少用户编号。" }, { status: 400 });
  if (id === auth.user.id) {
    return NextResponse.json({ error: "不能停用当前超管账号。" }, { status: 400 });
  }

  const parsed = parseAdminUserPatchInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  if (parsed.data.active !== undefined) {
    const ok = setUserActive(id, parsed.data.active);
    if (!ok) {
      return NextResponse.json(
        { error: "无法更新该用户（可能是超管或不存在）。" },
        { status: 400 },
      );
    }
  }

  return NextResponse.json({ ok: true });
}
