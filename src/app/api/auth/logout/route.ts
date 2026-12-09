import { NextResponse } from "next/server";
import { clearAccessCookie } from "@/lib/access-auth";

export const runtime = "nodejs";

export async function POST() {
  return NextResponse.json(
    { ok: true },
    {
      headers: {
        "Set-Cookie": clearAccessCookie(),
        "Cache-Control": "no-store",
      },
    },
  );
}
