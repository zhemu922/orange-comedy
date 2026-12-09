import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import {
  decideMemberRemoval,
  inviteExistingMember,
  removeMemberDirectly,
  requestMemberRemoval,
  respondToInvite,
} from "@/server/team/team-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "请求内容必须是 JSON 对象。" }, { status: 400 });

  if (body.action === "respond-invite") {
    if (
      typeof body.inviteId !== "string" ||
      (body.decision !== "accepted" && body.decision !== "rejected")
    ) {
      return NextResponse.json({ error: "邀请处理参数无效。" }, { status: 400 });
    }
    const result = respondToInvite(auth.user, body.inviteId, body.decision);
    if (result.status >= 400) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ overview: result.overview });
  }

  if (body.action === "request-removal") {
    if (typeof body.userId !== "string") {
      return NextResponse.json({ error: "请提供要申请移除的成员。" }, { status: 400 });
    }
    const result = requestMemberRemoval(auth.user, body.userId);
    if (result.status >= 400) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ request: result.request }, { status: result.status });
  }

  if (body.action === "decide-removal") {
    if (
      typeof body.requestId !== "string" ||
      (body.decision !== "approved" && body.decision !== "rejected")
    ) {
      return NextResponse.json({ error: "审批参数无效。" }, { status: 400 });
    }
    const result = decideMemberRemoval(auth.user, body.requestId, body.decision);
    if (result.status >= 400) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ overview: result.overview });
  }

  // Default: invite existing registered user by username.
  if (typeof body.username !== "string" || !body.username.trim()) {
    return NextResponse.json({ error: "请填写要邀请的用户名。" }, { status: 400 });
  }
  if (body.role !== "admin" && body.role !== "editor" && body.role !== "viewer") {
    return NextResponse.json({ error: "角色无效。" }, { status: 400 });
  }
  const result = inviteExistingMember(auth.user, {
    username: body.username.trim(),
    role: body.role,
  });
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ invite: result.invite }, { status: result.status });
}

export async function DELETE(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
  if (!body || typeof body.userId !== "string") {
    return NextResponse.json({ error: "请提供要移除的成员。" }, { status: 400 });
  }
  const result = removeMemberDirectly(auth.user, body.userId);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true });
}
