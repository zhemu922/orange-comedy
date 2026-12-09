import "server-only";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import {
  getMailProviderId,
  getSmsCodeTtlSeconds,
  getSmsProviderId,
  getSmsSendIntervalSeconds,
} from "@/lib/auth-config";
import {
  consumeChallenge,
  createVerificationChallenge,
  getLatestOpenChallenge,
  incrementChallengeAttempts,
  type VerificationChannel,
  type VerificationPurpose,
} from "@/lib/database-auth";
import { sendEmailVerificationCode, sendSmsVerificationCode } from "./messaging";

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("base64url");
}

function codesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function generateNumericCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function issueVerificationCode(input: {
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  targetNormalized: string;
  createdIp?: string | null;
  userId?: string | null;
}): Promise<
  | { ok: true; expiresInSeconds: number; debugCode?: string }
  | { ok: false; error: string; status: number }
> {
  const latest = getLatestOpenChallenge({
    channel: input.channel,
    purpose: input.purpose,
    targetNormalized: input.targetNormalized,
  });
  const intervalSeconds = getSmsSendIntervalSeconds();
  if (latest) {
    const createdMs = Date.parse(latest.createdAt);
    const elapsed = (Date.now() - createdMs) / 1000;
    if (Number.isFinite(createdMs) && elapsed < intervalSeconds) {
      return {
        ok: false,
        error: `发送过于频繁，请 ${Math.ceil(intervalSeconds - elapsed)} 秒后再试。`,
        status: 429,
      };
    }
  }

  const code = generateNumericCode();
  const ttl = getSmsCodeTtlSeconds();
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
  createVerificationChallenge({
    channel: input.channel,
    purpose: input.purpose,
    targetNormalized: input.targetNormalized,
    codeHash: hashCode(code),
    expiresAt,
    createdIp: input.createdIp,
    userId: input.userId,
  });

  if (input.channel === "sms") {
    const sent = await sendSmsVerificationCode({
      phone: input.targetNormalized,
      code,
      purpose: input.purpose,
    });
    if (!sent.ok) return { ok: false, error: sent.error, status: 503 };
  } else {
    const sent = await sendEmailVerificationCode({
      email: input.targetNormalized,
      code,
      purpose: input.purpose,
    });
    if (!sent.ok) return { ok: false, error: sent.error, status: 503 };
  }

  const mockChannel =
    input.channel === "sms" ? getSmsProviderId() === "mock" : getMailProviderId() === "mock";
  const exposeDebugCode = mockChannel && process.env.NODE_ENV !== "production";

  return {
    ok: true,
    expiresInSeconds: ttl,
    debugCode: exposeDebugCode ? code : undefined,
  };
}

export function verifyChallengeCode(input: {
  channel: VerificationChannel;
  purpose: VerificationPurpose;
  targetNormalized: string;
  code: string;
}): { ok: true; challengeId: string } | { ok: false; error: string } {
  const challenge = getLatestOpenChallenge({
    channel: input.channel,
    purpose: input.purpose,
    targetNormalized: input.targetNormalized,
  });
  if (!challenge) return { ok: false, error: "请先获取验证码。" };
  if (Date.parse(challenge.expiresAt) <= Date.now()) {
    return { ok: false, error: "验证码已过期，请重新获取。" };
  }
  if (challenge.attemptCount >= 5) {
    return { ok: false, error: "验证码尝试次数过多，请重新获取。" };
  }

  const matched = codesEqual(hashCode(input.code.trim()), challenge.codeHash);
  if (!matched) {
    incrementChallengeAttempts(challenge.id);
    return { ok: false, error: "验证码不正确。" };
  }

  consumeChallenge(challenge.id);
  return { ok: true, challengeId: challenge.id };
}
