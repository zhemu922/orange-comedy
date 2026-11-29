import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  appendCreationSessionMessage,
  createCreationSession,
  deleteCreativeSession,
  getCreationSession,
  getProject,
} from "@/lib/database";
import {
  parseCreativeSessionInput,
  parseCreativeSessionMessageInput,
} from "@/lib/request-validation";

export const runtime = "nodejs";

function isSessionId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
  );
}

export async function POST(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseCreativeSessionInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const input = parsed.data;
  if (input.projectId && !getProject(input.projectId))
    return NextResponse.json({ error: "项目不存在或已在回收站。" }, { status: 404 });
  const session = createCreationSession({
    id: input.id,
    conversationType: input.conversationType,
    projectId: input.projectId,
    presetId: input.presetId,
    currentDraft: input.currentDraft,
    greeting: input.greeting
      ? {
          role: input.greeting.role,
          text: input.greeting.text,
          metadata: input.greeting.metadata,
        }
      : undefined,
    messages: input.messages,
  });
  if (session.conversationType !== input.conversationType || session.projectId !== input.projectId)
    return NextResponse.json({ error: "创作会话编号已被使用，请重新开始。" }, { status: 409 });
  return NextResponse.json({ session }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const id = new URL(request.url).searchParams.get("sessionId");
  if (!isSessionId(id)) return NextResponse.json({ error: "创作会话编号无效。" }, { status: 400 });
  const session = getCreationSession(id);
  if (!session) return NextResponse.json({ error: "创作会话不存在。" }, { status: 404 });
  return NextResponse.json({ session }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const id = new URL(request.url).searchParams.get("sessionId");
  if (!isSessionId(id)) return NextResponse.json({ error: "创作会话编号无效。" }, { status: 400 });
  const session = getCreationSession(id);
  if (!session || session.status !== "created" || !session.projectId)
    return NextResponse.json({ error: "项目会话不存在。" }, { status: 404 });
  const parsed = parseCreativeSessionMessageInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  if (!appendCreationSessionMessage(id, parsed.data))
    return NextResponse.json({ error: "无法保存这条会话消息。" }, { status: 409 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const id = new URL(request.url).searchParams.get("sessionId");
  if (!isSessionId(id)) return NextResponse.json({ error: "创作会话编号无效。" }, { status: 400 });
  if (!deleteCreativeSession(id))
    return NextResponse.json({ error: "创作会话不存在。" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
