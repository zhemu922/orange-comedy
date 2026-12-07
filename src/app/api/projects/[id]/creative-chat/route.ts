import { requireApiUser } from "@/lib/access-auth";
import { parseProjectCreativeChatInput } from "@/lib/request-validation";
import { createProjectConversation } from "@/server/projects/project-conversation";
export const runtime = "nodejs";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  const input = parseProjectCreativeChatInput(await request.json().catch(() => null));
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  const { id } = await context.params;
  return createProjectConversation(id, input.data, { userId: auth.user.id });
}
