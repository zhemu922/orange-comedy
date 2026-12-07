import { NextResponse } from "next/server";
import {
  accessCookie,
  clearAccessCookie,
  createUserSessionToken,
  isAccessConfigured,
} from "@/lib/access-auth";
import { ensureTeamBootstrap, getUserAuthRow } from "@/lib/database-team";
import { verifyPassword } from "@/lib/password";
import { parseLoginInput } from "@/lib/request-validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isAccessConfigured())
    return NextResponse.json(
      { error: "请在服务端设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD 后重启。" },
      { status: 503 },
    );

  ensureTeamBootstrap();

  const parsed = parseLoginInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const user = getUserAuthRow(parsed.data.username);
  if (!user || !user.active || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json({ error: "用户名或密码不正确。" }, { status: 401 });
  }

  return NextResponse.json(
    {
      ok: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": accessCookie(createUserSessionToken(user.id)),
      },
    },
  );
}

export async function DELETE() {
  return NextResponse.json(
    { ok: true },
    {
      headers: {
        "Set-Cookie": clearAccessCookie(),
      },
    },
  );
}
