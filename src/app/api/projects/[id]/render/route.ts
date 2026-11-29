import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { parseVideoRenderInput } from "@/lib/request-validation";
import { queueVideoGeneration } from "@/server/projects/video-generation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseVideoRenderInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;
  const result = queueVideoGeneration(id, parsed.data);
  return NextResponse.json(result.body, { status: result.status });
}
