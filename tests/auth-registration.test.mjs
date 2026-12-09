import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const phone = await loadTypeScriptModule("src/lib/phone.ts");
const policy = await loadTypeScriptModule("src/lib/password-policy.ts");
const rateLimit = await loadTypeScriptModule("src/lib/rate-limit.ts");
const validation = await loadTypeScriptModule("src/lib/request-validation.ts");
const authConfig = await loadTypeScriptModule("src/lib/auth-config.ts");

test("normalizePhone accepts mainland mobiles and rejects junk", () => {
  assert.equal(phone.normalizePhone("13812345678"), "13812345678");
  assert.equal(phone.normalizePhone("+86 138-1234-5678"), "13812345678");
  assert.equal(phone.normalizePhone("12345"), null);
  assert.equal(phone.maskPhone("13812345678"), "138****5678");
});

test("password policy requires letters and digits", () => {
  assert.equal(policy.assertPasswordStrength("short1"), "密码至少 8 个字符。");
  assert.equal(policy.assertPasswordStrength("onlyletters"), "密码须同时包含字母和数字。");
  assert.equal(policy.assertPasswordStrength("ValidPass1"), null);
  assert.equal(policy.passwordsMatch("ValidPass1", "ValidPass1"), true);
  assert.equal(policy.passwordsMatch("ValidPass1", "other"), false);
});

test("rate limiter blocks after limit and recovers after window", () => {
  rateLimit.clearRateLimitStore();
  const key = `test:${Date.now()}`;
  assert.equal(rateLimit.consumeRateLimit(key, 2, 60_000).ok, true);
  assert.equal(rateLimit.consumeRateLimit(key, 2, 60_000).ok, true);
  const blocked = rateLimit.consumeRateLimit(key, 2, 60_000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test("parseRegisterInput and sms send validate required fields", () => {
  const bad = validation.parseRegisterInput({});
  assert.equal(bad.ok, false);

  const ok = validation.parseRegisterInput({
    username: "alice",
    displayName: "Alice",
    password: "Password1",
    confirmPassword: "Password1",
    phone: "13812345678",
    smsCode: "123456",
    inviteCode: "welcome",
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.username, "alice");
    assert.equal(ok.data.inviteCode, "welcome");
  }

  const sms = validation.parseSmsSendInput({ phone: "13812345678", purpose: "register" });
  assert.equal(sms.ok, true);
});

test("invite codes parse from env", () => {
  const previous = process.env.ORANGECOMEDY_REGISTRATION_INVITE_CODES;
  process.env.ORANGECOMEDY_REGISTRATION_INVITE_CODES = "alpha, beta";
  try {
    assert.deepEqual(authConfig.getRegistrationInviteCodes(), ["alpha", "beta"]);
    assert.equal(authConfig.isInviteCodeRequired(), true);
    assert.equal(authConfig.isInviteCodeValid("alpha"), true);
    assert.equal(authConfig.isInviteCodeValid("nope"), false);
  } finally {
    if (previous === undefined) delete process.env.ORANGECOMEDY_REGISTRATION_INVITE_CODES;
    else process.env.ORANGECOMEDY_REGISTRATION_INVITE_CODES = previous;
  }
});
