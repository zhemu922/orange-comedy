import { authorizeApiRequest } from "@/lib/access-auth";
import { parseFieldRevisionInput } from "@/lib/request-validation";
import { createFieldRevision } from "@/server/projects/field-revision";
export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  const input = parseFieldRevisionInput(await request.json().catch(() => null));
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  const { id } = await params;
  return createFieldRevision(id, input.data);
}
