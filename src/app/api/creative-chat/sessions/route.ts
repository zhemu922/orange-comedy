import { authorizeApiRequest } from "@/lib/access-auth";
import { listCreativeSessions } from "@/lib/database";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  return NextResponse.json(
    { sessions: listCreativeSessions() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
