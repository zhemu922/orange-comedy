import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE_NAME, isAccessConfigured, verifyAccessToken } from "@/lib/access-auth";

const PUBLIC_PATHS = new Set([
  "/login",
  "/register",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/register",
  "/api/auth/sms/send",
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/_next/") || pathname === "/favicon.ico")
    return NextResponse.next();
  if (!isAccessConfigured()) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    if (pathname.startsWith("/api/"))
      return NextResponse.json(
        { error: "服务尚未配置访问密码，请设置 ORANGECOMEDY_ACCESS_PASSWORD。" },
        { status: 503 },
      );
    return NextResponse.redirect(new URL("/login?setup=required", request.url));
  }
  if (verifyAccessToken(request.cookies.get(ACCESS_COOKIE_NAME)?.value)) return NextResponse.next();
  if (pathname.startsWith("/api/"))
    return NextResponse.json({ error: "登录状态已失效，请重新登录。" }, { status: 401 });
  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
