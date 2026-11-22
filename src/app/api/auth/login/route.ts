import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ACCESS_COOKIE_NAME,
  accessCookie,
  createAccessToken,
  getAccessPassword,
  isAccessConfigured,
} from "@/lib/access-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isAccessConfigured())
    return NextResponse.json(
      { error: "请在服务端设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD 后重启。" },
      { status: 503 },
    );
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const supplied =
    typeof body?.password === "string" ? Buffer.from(body.password) : Buffer.alloc(0);
  const expected = Buffer.from(getAccessPassword());
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected))
    return NextResponse.json({ error: "访问密码不正确。" }, { status: 401 });
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store", "Set-Cookie": accessCookie(createAccessToken()) } },
  );
  return response;
}

export async function DELETE() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return NextResponse.json(
    { ok: true },
    {
      headers: {
        "Set-Cookie": `${ACCESS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`,
      },
    },
  );
}
