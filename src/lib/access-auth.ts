import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const ACCESS_COOKIE_NAME = "orange_comedy_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

export function getAccessPassword(): string {
  return process.env.ORANGECOMEDY_ACCESS_PASSWORD ?? "";
}

export function isAccessConfigured(): boolean {
  return getAccessPassword().length >= 12;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createAccessToken(now = Date.now()): string {
  const password = getAccessPassword();
  if (password.length < 12)
    throw new Error("请设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD。");
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiresAt);
  return `${payload}.${sign(payload, password)}`;
}

export function verifyAccessToken(token: string | undefined, now = Date.now()): boolean {
  const password = getAccessPassword();
  if (password.length < 12 || !token) return false;
  const [expiresAtText, signature, extra] = token.split(".");
  if (!expiresAtText || !signature || extra !== undefined) return false;
  const expiresAt = Number(expiresAtText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) return false;
  const expected = Buffer.from(sign(expiresAtText, password));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function authorizeApiRequest(request: Request): NextResponse | null {
  if (!isAccessConfigured()) {
    return process.env.NODE_ENV === "production"
      ? NextResponse.json(
          { error: "服务尚未配置访问密码，请设置 ORANGECOMEDY_ACCESS_PASSWORD。" },
          { status: 503 },
        )
      : null;
  }
  const token = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ACCESS_COOKIE_NAME}=`))
    ?.slice(ACCESS_COOKIE_NAME.length + 1);
  return verifyAccessToken(token)
    ? null
    : NextResponse.json(
        { error: "登录状态已失效，请重新登录。" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
}

export function accessCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${ACCESS_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}
