import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { parseShotPatchInput, parseShotReviseInput } from "@/lib/request-validation";
import { reviseShot, saveShotPatch } from "@/server/projects/shot-editing";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; shotId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseShotPatchInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, shotId } = await context.params;
  const outcome = saveShotPatch(id, shotId, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; shotId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseShotReviseInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, shotId } = await context.params;
  const outcome = await reviseShot(id, shotId, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}
