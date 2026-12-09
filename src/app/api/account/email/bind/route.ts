import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { bindUserEmail, findUserIdByEmail } from "@/lib/database-auth";
import { normalizeEmail } from "@/lib/phone";
import { parseEmailBindConfirmInput } from "@/lib/request-validation";
import { verifyChallengeCode } from "@/server/auth/verification";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;

  const parsed = parseEmailBindConfirmInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const email = normalizeEmail(parsed.data.email);
  if (!email) return NextResponse.json({ error: "请输入有效的邮箱。" }, { status: 400 });

  const existing = findUserIdByEmail(email);
  if (existing && existing !== auth.user.id) {
    return NextResponse.json({ error: "该邮箱已绑定其他账号。" }, { status: 409 });
  }

  const verified = verifyChallengeCode({
    channel: "email",
    purpose: "bind_email",
    targetNormalized: email,
    code: parsed.data.code,
  });
  if (!verified.ok) return NextResponse.json({ error: verified.error }, { status: 400 });

  bindUserEmail(auth.user.id, email);
  return NextResponse.json({ ok: true });
}
