import { authorizeApiRequest } from "@/lib/access-auth";
import { parseCreationConversationInput } from "@/lib/request-validation";
import { createStoryConversation } from "@/server/creation/story-conversation";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const auth = authorizeApiRequest(request);
  if (auth) return auth;
  const input = parseCreationConversationInput(await request.json().catch(() => null));
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  return createStoryConversation(input.data);
}
