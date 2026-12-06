import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { parseEpisodePatchInput, parseEpisodeReviseInput } from "@/lib/request-validation";
import { reviseEpisodeScript, saveEpisodePatch } from "@/server/projects/episode-editing";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseEpisodePatchInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;
  const outcome = saveEpisodePatch(id, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseEpisodeReviseInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;
  const outcome = await reviseEpisodeScript(id, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}
