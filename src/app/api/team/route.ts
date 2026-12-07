import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/access-auth";
import { getTeamOverview } from "@/server/team/team-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requirePermission(request, "read");
  if ("response" in auth) return auth.response;
  return NextResponse.json(getTeamOverview());
}
