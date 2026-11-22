import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { createCreationSession, getCreationSession } from "@/lib/database";

export const runtime = "nodejs";

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isSessionId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
  );
}

export async function POST(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const body = (await request.json().catch(() => null)) as RecordValue | null;
  if (!body || !isSessionId(body.id)) {
    return NextResponse.json({ error: "创作会话编号无效。" }, { status: 400 });
  }
  const greeting = isRecord(body.greeting) ? body.greeting : {};
  const text = typeof greeting.text === "string" ? greeting.text.trim().slice(0, 4_000) : "";
  if (!text) return NextResponse.json({ error: "创作会话需要一条开场消息。" }, { status: 400 });

  const metadata: RecordValue = {};
  if (Array.isArray(greeting.quickReplies)) {
    metadata.quickReplies = greeting.quickReplies
      .filter((item): item is string => typeof item === "string")
      .slice(0, 8)
      .map((item) => item.slice(0, 120));
  }
  const currentDraft = isRecord(body.currentDraft) ? body.currentDraft : null;
  const session = createCreationSession({
    id: body.id,
    presetId: typeof body.presetId === "string" ? body.presetId.slice(0, 80) : null,
    currentDraft,
    greeting: { role: "assistant", text, metadata: Object.keys(metadata).length ? metadata : null },
  });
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
