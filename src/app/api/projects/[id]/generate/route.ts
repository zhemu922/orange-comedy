import { requirePermission } from "@/lib/access-auth";
import { assertWithinBudget } from "@/lib/cost-ledger";
import { NextResponse } from "next/server";
import { parseCreativeGenerationInput } from "@/lib/request-validation";
import { queueCreativeGeneration } from "@/server/projects/creative-generation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = requirePermission(request, "generate");
  if ("response" in auth) return auth.response;
  const parsed = parseCreativeGenerationInput(
    request.body === null ? {} : await request.json().catch(() => null),
  );
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id } = await context.params;

  const budget = assertWithinBudget(auth.user, {
    category: "text",
    quantity: 20,
    projectId: id,
    note: "创作流水线预检",
  });
  if (!budget.ok) {
    return NextResponse.json({ error: budget.error, code: budget.code }, { status: 402 });
  }

  const result = queueCreativeGeneration(id, parsed.data, { userId: auth.user.id });
  return NextResponse.json(result.body, { status: result.status });
}
