import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { listUsersForAdmin } from "@/lib/database-auth";
import { maskEmail, maskPhone } from "@/lib/phone";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  if (auth.user.role !== "owner") {
    return NextResponse.json({ error: "仅超管可查看用户列表。" }, { status: 403 });
  }

  const users = listUsersForAdmin().map((user) => ({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
    phoneMasked: maskPhone(user.phone),
    emailMasked: maskEmail(user.email),
    phoneVerified: Boolean(user.phoneVerifiedAt),
    emailVerified: Boolean(user.emailVerifiedAt),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  }));

  return NextResponse.json({ users });
}
