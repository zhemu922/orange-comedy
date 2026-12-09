import "server-only";

import {
  assertMessagingProvidersSafeForProduction,
  getMailProviderId,
  getSmsProviderId,
} from "@/lib/auth-config";

export type SendSmsResult = { ok: true } | { ok: false; error: string };
export type SendMailResult = { ok: true } | { ok: false; error: string };

export async function sendSmsVerificationCode(input: {
  phone: string;
  code: string;
  purpose: string;
}): Promise<SendSmsResult> {
  assertMessagingProvidersSafeForProduction();
  const provider = getSmsProviderId();
  if (provider === "mock") {
    console.info(
      `[orange-comedy sms:mock] phone=${input.phone} purpose=${input.purpose} code=${input.code}`,
    );
    return { ok: true };
  }
  // Real adapters reserved — keys supplied before production launch.
  return {
    ok: false,
    error: `短信通道 ${provider} 尚未接入密钥，请保持 mock 或上线前完成对接。`,
  };
}

export async function sendEmailVerificationCode(input: {
  email: string;
  code: string;
  purpose: string;
}): Promise<SendMailResult> {
  assertMessagingProvidersSafeForProduction();
  const provider = getMailProviderId();
  if (provider === "mock") {
    console.info(
      `[orange-comedy mail:mock] email=${input.email} purpose=${input.purpose} code=${input.code}`,
    );
    return { ok: true };
  }
  return {
    ok: false,
    error: `邮件通道 ${provider} 尚未接入密钥，请保持 mock 或上线前完成对接。`,
  };
}
