import "server-only";

import {
  getRegistrationRateLimitPerHour,
  isInviteCodeRequired,
  isInviteCodeValid,
  isRegistrationEnabled,
} from "@/lib/auth-config";
import {
  createPersonalUser,
  findUserIdByPhone,
  findUserIdByUsername,
  type UserAccountRow,
} from "@/lib/database-auth";
import { assertPasswordStrength, passwordsMatch } from "@/lib/password-policy";
import { normalizePhone } from "@/lib/phone";
import { clientIpFromRequest, consumeRateLimit } from "@/lib/rate-limit";
import { verifyChallengeCode } from "./verification";

export type RegisterInput = {
  username: string;
  displayName: string;
  password: string;
  confirmPassword: string;
  phone: string;
  smsCode: string;
  inviteCode?: string;
};

export function registerPersonalAccount(
  input: RegisterInput,
  request: Request,
): { ok: true; user: UserAccountRow } | { ok: false; error: string; status: number } {
  if (!isRegistrationEnabled()) {
    return { ok: false, error: "当前未开放自助注册。", status: 403 };
  }

  const ip = clientIpFromRequest(request);
  const rate = consumeRateLimit(
    `register:ip:${ip}`,
    getRegistrationRateLimitPerHour(),
    60 * 60 * 1000,
  );
  if (!rate.ok) {
    return {
      ok: false,
      error: `注册过于频繁，请 ${rate.retryAfterSeconds} 秒后再试。`,
      status: 429,
    };
  }

  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return {
      ok: false,
      error: "用户名需为 3–32 位字母、数字、点、下划线或短横线。",
      status: 400,
    };
  }
  if (findUserIdByUsername(username)) {
    return { ok: false, error: "用户名已被占用。", status: 409 };
  }

  const displayName = input.displayName.trim();
  if (!displayName || displayName.length > 64) {
    return { ok: false, error: "请填写有效的显示名。", status: 400 };
  }

  const passwordError = assertPasswordStrength(input.password);
  if (passwordError) return { ok: false, error: passwordError, status: 400 };
  if (input.password.toLowerCase() === username) {
    return { ok: false, error: "密码不能与用户名相同。", status: 400 };
  }
  if (!passwordsMatch(input.password, input.confirmPassword)) {
    return { ok: false, error: "两次输入的密码不一致。", status: 400 };
  }

  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: "请输入有效的手机号。", status: 400 };
  if (findUserIdByPhone(phone)) {
    return { ok: false, error: "该手机号已绑定其他账号。", status: 409 };
  }

  if (isInviteCodeRequired() && !isInviteCodeValid(input.inviteCode ?? "")) {
    return { ok: false, error: "邀请码无效。", status: 400 };
  }

  const verified = verifyChallengeCode({
    channel: "sms",
    purpose: "register",
    targetNormalized: phone,
    code: input.smsCode,
  });
  if (!verified.ok) return { ok: false, error: verified.error, status: 400 };

  try {
    const user = createPersonalUser({
      username,
      displayName,
      password: input.password,
      phone,
      role: "editor",
    });
    return { ok: true, user };
  } catch (error) {
    const message = error instanceof Error ? error.message : "注册失败。";
    if (message.includes("UNIQUE") || message.includes("unique")) {
      return { ok: false, error: "用户名或手机号已被占用。", status: 409 };
    }
    return { ok: false, error: message, status: 500 };
  }
}
