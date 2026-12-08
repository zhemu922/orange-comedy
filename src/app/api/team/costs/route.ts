import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access-auth";
import { getTeamCostDashboard } from "@/server/team/team-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requirePermission(request, "read");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const projectId = url.searchParams.get("projectId");
  return NextResponse.json(
    getTeamCostDashboard({
      from,
      to,
      projectId,
    }),
  );
}
