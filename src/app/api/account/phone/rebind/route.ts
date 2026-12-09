import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { findUserIdByPhone, rebindUserPhone } from "@/lib/database-auth";
import { normalizePhone } from "@/lib/phone";
import { parsePhoneRebindInput } from "@/lib/request-validation";
import { verifyChallengeCode } from "@/server/auth/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;

  const parsed = parsePhoneRebindInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const phone = normalizePhone(parsed.data.phone);
  if (!phone) return NextResponse.json({ error: "请输入有效的手机号。" }, { status: 400 });

  const existing = findUserIdByPhone(phone);
  if (existing && existing !== auth.user.id) {
    return NextResponse.json({ error: "该手机号已绑定其他账号。" }, { status: 409 });
  }

  const verified = verifyChallengeCode({
    channel: "sms",
    purpose: "rebind_phone",
    targetNormalized: phone,
    code: parsed.data.smsCode,
  });
  if (!verified.ok) return NextResponse.json({ error: verified.error }, { status: 400 });

  rebindUserPhone(auth.user.id, phone);
  return NextResponse.json({ ok: true });
}
