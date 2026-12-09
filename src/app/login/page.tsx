import { isAccessConfigured } from "@/lib/access-auth";
import { isRegistrationEnabled } from "@/lib/auth-config";
import AccessLogin from "@/components/access-login";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; setup?: string }>;
}) {
  const query = await searchParams;
  const next =
    typeof query.next === "string" && query.next.startsWith("/") && !query.next.startsWith("//")
      ? query.next
      : "/";
  return (
    <AccessLogin
      configured={isAccessConfigured()}
      nextPath={next}
      setupRequired={query.setup === "required"}
      registrationEnabled={isRegistrationEnabled()}
    />
  );
}
