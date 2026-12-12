import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getAccessPassword, isAccessConfigured, isAccessCookieSecure } from "./access-auth-config";
import type { SessionUser, TeamPermission } from "./team-types";
import { roleHasPermission } from "./team-types";

export { getAccessPassword, isAccessConfigured, isAccessCookieSecure } from "./access-auth-config";

export const ACCESS_COOKIE_NAME = "orange_comedy_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function readCookieToken(request: Request): string | undefined {
  return (request.headers.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ACCESS_COOKIE_NAME}=`))
    ?.slice(ACCESS_COOKIE_NAME.length + 1);
}

/** @deprecated Prefer createUserSessionToken. Kept for unit tests of HMAC shape. */
export function createAccessToken(now = Date.now()): string {
  return createUserSessionToken("legacy-bootstrap", now);
}

export function createUserSessionToken(userId: string, now = Date.now()): string {
  const password = getAccessPassword();
  if (password.length < 12)
    throw new Error("请设置至少 12 个字符的 ORANGECOMEDY_ACCESS_PASSWORD。");
  if (!userId.trim()) throw new Error("无效的用户会话。");
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = `v2.${userId}.${expiresAt}`;
  return `${payload}.${sign(payload, password)}`;
}

export function verifyAccessToken(token: string | undefined, now = Date.now()): boolean {
  return Boolean(readSessionUserId(token, now));
}

export function readSessionUserId(token: string | undefined, now = Date.now()): string | null {
  const password = getAccessPassword();
  if (password.length < 12 || !token) return null;
  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== "v2") return null;
  const [, userId, expiresAtText, signature] = parts;
  if (!userId || !expiresAtText || !signature) return null;
  const expiresAt = Number(expiresAtText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) return null;
  const payload = `v2.${userId}.${expiresAtText}`;
  const expected = Buffer.from(sign(payload, password));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  return userId;
}

function loadSessionUser(userId: string): SessionUser | null {
  // Lazy import avoids circular init with database-team ↔ connection.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const team = require("./database-team") as typeof import("./database-team");
  team.ensureTeamBootstrap();
  return team.getUserById(userId);
}

export function getRequestSessionUser(request: Request, now = Date.now()): SessionUser | null {
  if (!isAccessConfigured()) {
    if (process.env.NODE_ENV === "production") return null;
    return null;
  }
  const userId = readSessionUserId(readCookieToken(request), now);
  if (!userId) return null;
  return loadSessionUser(userId);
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
  const user = getRequestSessionUser(request);
  return user
    ? null
    : NextResponse.json(
        { error: "登录状态已失效，请重新登录。" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
}

export function requireApiUser(
  request: Request,
): { user: SessionUser } | { response: NextResponse } {
  const denied = authorizeApiRequest(request);
  if (denied) return { response: denied };
  if (!isAccessConfigured() && process.env.NODE_ENV !== "production") {
    // Dev without password: synthetic owner for local exploration.
    return {
      user: {
        id: "dev-local",
        username: "dev",
        displayName: "Dev",
        role: "owner",
        active: true,
      },
    };
  }
  const user = getRequestSessionUser(request);
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "登录状态已失效，请重新登录。" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  return { user };
}

export function requirePermission(
  request: Request,
  permission: TeamPermission,
): { user: SessionUser } | { response: NextResponse } {
  const result = requireApiUser(request);
  if ("response" in result) return result;
  if (!roleHasPermission(result.user.role, permission)) {
    return {
      response: NextResponse.json({ error: "当前角色无权执行此操作。" }, { status: 403 }),
    };
  }
  return result;
}

export function accessCookie(token: string): string {
  const secure = isAccessCookieSecure() ? "; Secure" : "";
  return `${ACCESS_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL_SECONDS}${secure}`;
}

export function clearAccessCookie(): string {
  const secure = isAccessCookieSecure() ? "; Secure" : "";
  return `${ACCESS_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}
