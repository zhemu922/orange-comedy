import { NextResponse } from "next/server";
import { isAccessConfigured, requireApiUser } from "@/lib/access-auth";
import { getRegistrationRateLimitPerHour, isRegistrationEnabled } from "@/lib/auth-config";
import { findUserIdByPhone } from "@/lib/database-auth";
import { ensureTeamBootstrap } from "@/lib/database-team";
import { normalizePhone } from "@/lib/phone";
import { clientIpFromRequest, consumeRateLimit } from "@/lib/rate-limit";
import { parseSmsSendInput } from "@/lib/request-validation";
import { issueVerificationCode } from "@/server/auth/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isAccessConfigured())
    return NextResponse.json(
      { error: "请在服务端设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD 后重启。" },
      { status: 503 },
    );

  ensureTeamBootstrap();

  const parsed = parseSmsSendInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return NextResponse.json({ error: "请输入有效的手机号。" }, { status: 400 });

  const ip = clientIpFromRequest(request);
  const rate = consumeRateLimit(
    `sms:ip:${ip}`,
    getRegistrationRateLimitPerHour() * 2,
    60 * 60 * 1000,
  );
  if (!rate.ok) {
    return NextResponse.json(
      { error: `发送过于频繁，请 ${rate.retryAfterSeconds} 秒后再试。` },
      { status: 429 },
    );
  }

  let userId: string | null = null;
  if (parsed.data.purpose === "register") {
    if (!isRegistrationEnabled()) {
      return NextResponse.json({ error: "当前未开放自助注册。" }, { status: 403 });
    }
    if (findUserIdByPhone(phone)) {
      return NextResponse.json({ error: "该手机号已绑定其他账号。" }, { status: 409 });
    }
  } else if (parsed.data.purpose === "rebind_phone") {
    const auth = requireApiUser(request);
    if ("response" in auth) return auth.response;
    const occupied = findUserIdByPhone(phone);
    if (occupied && occupied !== auth.user.id) {
      return NextResponse.json({ error: "该手机号已绑定其他账号。" }, { status: 409 });
    }
    userId = auth.user.id;
  }

  const issued = await issueVerificationCode({
    channel: "sms",
    purpose: parsed.data.purpose,
    targetNormalized: phone,
    createdIp: ip,
    userId,
  });
  if (!issued.ok) {
    return NextResponse.json({ error: issued.error }, { status: issued.status });
  }

  return NextResponse.json({
    ok: true,
    expiresInSeconds: issued.expiresInSeconds,
    provider: "configured",
    ...(issued.debugCode ? { debugCode: issued.debugCode } : {}),
  });
}
