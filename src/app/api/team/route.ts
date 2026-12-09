import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { createTeamForUser, getTeamOverview } from "@/server/team/team-service";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  return NextResponse.json(getTeamOverview(auth.user));
}

export async function POST(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "请填写团队名称。" }, { status: 400 });
  }
  const result = createTeamForUser(auth.user, body.name.trim());
  if (result.status >= 400) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(
    { team: result.team, overview: result.overview },
    { status: result.status },
  );
}
