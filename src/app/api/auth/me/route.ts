import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import { getUserMonthSpend, getUserMonthlyLimit } from "@/lib/database-team";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;
  return NextResponse.json({
    user: auth.user,
    seat: {
      monthlyLimitCents: getUserMonthlyLimit(auth.user.id),
      spentThisMonthCents: getUserMonthSpend(auth.user.id),
    },
  });
}
