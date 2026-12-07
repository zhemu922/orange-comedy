import { requireApiUser } from "@/lib/access-auth";
import { parseCreationConversationInput } from "@/lib/request-validation";
import { createStoryConversation } from "@/server/creation/story-conversation";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  const input = parseCreationConversationInput(await request.json().catch(() => null));
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  return createStoryConversation(input.data, { userId: auth.user.id });
}
