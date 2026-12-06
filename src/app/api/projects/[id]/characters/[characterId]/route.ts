import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { parseCharacterPatchInput, parseCharacterReviseInput } from "@/lib/request-validation";
import { reviseCharacter, saveCharacterPatch } from "@/server/projects/character-editing";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseCharacterPatchInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, characterId } = await context.params;
  const outcome = saveCharacterPatch(id, characterId, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const parsed = parseCharacterReviseInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, characterId } = await context.params;
  const outcome = await reviseCharacter(id, characterId, parsed.data);
  return NextResponse.json(outcome.body, { status: outcome.status });
}
