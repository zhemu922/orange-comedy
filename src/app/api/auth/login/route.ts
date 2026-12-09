import { NextResponse } from "next/server";
import {
  accessCookie,
  clearAccessCookie,
  createUserSessionToken,
  isAccessConfigured,
} from "@/lib/access-auth";
import { getLoginFailureLimit, getLoginFailureWindowMinutes } from "@/lib/auth-config";
import { getUserAuthByUsernameOrPhone, touchUserLastLogin } from "@/lib/database-auth";
import { ensureTeamBootstrap, syncSuperadminCredentialsFromEnv } from "@/lib/database-team";
import { verifyPassword } from "@/lib/password";
import { clientIpFromRequest, consumeRateLimit, peekRateLimitRemaining } from "@/lib/rate-limit";
import { parseLoginInput } from "@/lib/request-validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isAccessConfigured())
    return NextResponse.json(
      { error: "请在服务端设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD 后重启。" },
      { status: 503 },
    );

  ensureTeamBootstrap();
  syncSuperadminCredentialsFromEnv();

  const ip = clientIpFromRequest(request);
  const failureLimit = getLoginFailureLimit();
  const windowMs = getLoginFailureWindowMinutes() * 60 * 1000;
  const failKey = `login:fail:${ip}`;
  if (peekRateLimitRemaining(failKey, failureLimit) <= 0) {
    return NextResponse.json({ error: "尝试次数过多，请稍后再试。" }, { status: 429 });
  }

  const parsed = parseLoginInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const user = getUserAuthByUsernameOrPhone(parsed.data.username);
  if (!user || !user.active || !verifyPassword(parsed.data.password, user.passwordHash)) {
    consumeRateLimit(failKey, failureLimit, windowMs);
    return NextResponse.json({ error: "账号或密码不正确。" }, { status: 401 });
  }

  touchUserLastLogin(user.id);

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
