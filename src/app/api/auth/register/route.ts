import { NextResponse } from "next/server";
import { accessCookie, createUserSessionToken, isAccessConfigured } from "@/lib/access-auth";
import { ensureTeamBootstrap } from "@/lib/database-team";
import { parseRegisterInput } from "@/lib/request-validation";
import { registerPersonalAccount } from "@/server/auth/register-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isAccessConfigured())
    return NextResponse.json(
      { error: "请在服务端设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD 后重启。" },
      { status: 503 },
    );

  ensureTeamBootstrap();

  const parsed = parseRegisterInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const result = registerPersonalAccount(parsed.data, request);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    {
      ok: true,
      user: {
        id: result.user.id,
        username: result.user.username,
        displayName: result.user.displayName,
        role: result.user.role,
      },
    },
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": accessCookie(createUserSessionToken(result.user.id)),
      },
    },
  );
}
