import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const auth = await loadTypeScriptModule("src/lib/access-auth.ts");

test("signed access tokens validate, expire, and reject tampering", () => {
  const previousPassword = process.env.ORANGECOMEDY_ACCESS_PASSWORD;
  process.env.ORANGECOMEDY_ACCESS_PASSWORD = "test-password-at-least-12-characters";
  try {
    const now = 1_900_000_000_000;
    const token = auth.createAccessToken(now);
    assert.equal(auth.verifyAccessToken(token, now), true);
    assert.equal(auth.verifyAccessToken(token, now + 8 * 60 * 60 * 1000), false);
    assert.equal(auth.verifyAccessToken(`${token}x`, now), false);
    assert.equal(auth.verifyAccessToken("not-a-token", now), false);
    assert.equal(auth.readSessionUserId(token, now), "legacy-bootstrap");
  } finally {
    if (previousPassword === undefined) delete process.env.ORANGECOMEDY_ACCESS_PASSWORD;
    else process.env.ORANGECOMEDY_ACCESS_PASSWORD = previousPassword;
  }
});

test("access cookies honor ORANGECOMEDY_COOKIE_SECURE override", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousCookieSecure = process.env.ORANGECOMEDY_COOKIE_SECURE;
  process.env.NODE_ENV = "production";
  try {
    delete process.env.ORANGECOMEDY_COOKIE_SECURE;
    assert.match(auth.accessCookie("tok"), /; Secure(?:;|$)/);
    assert.match(auth.clearAccessCookie(), /; Secure(?:;|$)/);

    process.env.ORANGECOMEDY_COOKIE_SECURE = "false";
    assert.equal(auth.isAccessCookieSecure(), false);
    assert.doesNotMatch(auth.accessCookie("tok"), /; Secure(?:;|$)/);
    assert.doesNotMatch(auth.clearAccessCookie(), /; Secure(?:;|$)/);

    process.env.ORANGECOMEDY_COOKIE_SECURE = "true";
    assert.equal(auth.isAccessCookieSecure(), true);
    assert.match(auth.accessCookie("tok"), /; Secure(?:;|$)/);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousCookieSecure === undefined) delete process.env.ORANGECOMEDY_COOKIE_SECURE;
    else process.env.ORANGECOMEDY_COOKIE_SECURE = previousCookieSecure;
  }
});
