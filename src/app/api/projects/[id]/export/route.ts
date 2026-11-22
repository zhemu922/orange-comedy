import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/database";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(_request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), project }, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="orange-comedy-${id}.json"`,
    },
  });
}
