import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access-auth";
import { parseTeamBudgetInput } from "@/lib/request-validation";
import { saveTeamBudget } from "@/server/team/team-service";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const auth = requirePermission(request, "manage_budget");
  if ("response" in auth) return auth.response;
  const parsed = parseTeamBudgetInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const result = saveTeamBudget(auth.user, parsed.data);
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ budget: result.budget });
}
