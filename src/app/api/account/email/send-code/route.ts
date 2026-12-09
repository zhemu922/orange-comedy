import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { findUserIdByEmail } from "@/lib/database-auth";
import { normalizeEmail } from "@/lib/phone";
import { clientIpFromRequest, consumeRateLimit } from "@/lib/rate-limit";
import { parseEmailBindSendInput } from "@/lib/request-validation";
import { issueVerificationCode } from "@/server/auth/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;

  const parsed = parseEmailBindSendInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  if (!email) return NextResponse.json({ error: "请输入有效的邮箱。" }, { status: 400 });

  const existing = findUserIdByEmail(email);
  if (existing && existing !== auth.user.id) {
    return NextResponse.json({ error: "该邮箱已绑定其他账号。" }, { status: 409 });
  }

  const ip = clientIpFromRequest(request);
  const rate = consumeRateLimit(`email:ip:${ip}`, 10, 60 * 60 * 1000);
  if (!rate.ok) {
    return NextResponse.json(
      { error: `发送过于频繁，请 ${rate.retryAfterSeconds} 秒后再试。` },
      { status: 429 },
    );
  }

  const issued = await issueVerificationCode({
    channel: "email",
    purpose: "bind_email",
    targetNormalized: email,
    createdIp: ip,
    userId: auth.user.id,
  });
  if (!issued.ok) {
    return NextResponse.json({ error: issued.error }, { status: issued.status });
  }

  return NextResponse.json({
    ok: true,
    expiresInSeconds: issued.expiresInSeconds,
    ...(issued.debugCode ? { debugCode: issued.debugCode } : {}),
  });
}
