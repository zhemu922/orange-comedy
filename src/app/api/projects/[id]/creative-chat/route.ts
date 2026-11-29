import { authorizeApiRequest } from "@/lib/access-auth";
import { parseProjectCreativeChatInput } from "@/lib/request-validation";
import { createProjectConversation } from "@/server/projects/project-conversation";
export const runtime = "nodejs";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  const input = parseProjectCreativeChatInput(await request.json().catch(() => null));
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  const { id } = await params;
  return createProjectConversation(id, input.data);
}
