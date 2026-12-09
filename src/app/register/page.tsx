import AccessRegister from "@/components/access-register";
import { isAccessConfigured } from "@/lib/access-auth";
import { isInviteCodeRequired } from "@/lib/auth-config";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return (
    <AccessRegister configured={isAccessConfigured()} inviteRequired={isInviteCodeRequired()} />
  );
}
