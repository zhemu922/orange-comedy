import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/access-auth";
import {
  getRegistrationInviteCodes,
  isInviteCodeRequired,
  isRegistrationEnabled,
} from "@/lib/auth-config";
import { getUserAccountById } from "@/lib/database-auth";
import { getUserMonthSpend, getUserMonthlyLimit } from "@/lib/database-team";
import { maskEmail, maskPhone } from "@/lib/phone";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = requireApiUser(request);
  if ("response" in auth) return auth.response;

  const account = getUserAccountById(auth.user.id);
  const isSuperAdmin = auth.user.role === "owner";

  return NextResponse.json({
    user: {
      ...auth.user,
      phoneMasked: maskPhone(account?.phone),
      emailMasked: maskEmail(account?.email),
      phoneVerified: Boolean(account?.phoneVerifiedAt),
      emailVerified: Boolean(account?.emailVerifiedAt),
      isSuperAdmin,
    },
    seat: {
      monthlyLimitCents: getUserMonthlyLimit(auth.user.id),
      spentThisMonthCents: getUserMonthSpend(auth.user.id),
    },
    registration: isSuperAdmin
      ? {
          enabled: isRegistrationEnabled(),
          inviteCodeRequired: isInviteCodeRequired(),
          inviteCodeCount: getRegistrationInviteCodes().length,
        }
      : undefined,
  });
}
