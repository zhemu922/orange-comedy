import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const auth = await loadTypeScriptModule("src/lib/access-auth.ts");
const password = await loadTypeScriptModule("src/lib/password.ts");
const teamTypes = await loadTypeScriptModule("src/lib/team-types.ts");

test("user session tokens validate and reject tampering", () => {
  const previousPassword = process.env.ORANGECOMEDY_ACCESS_PASSWORD;
  process.env.ORANGECOMEDY_ACCESS_PASSWORD = "test-password-at-least-12-characters";
  try {
    const now = 1_900_000_000_000;
    const token = auth.createUserSessionToken("user-123", now);
    assert.equal(auth.verifyAccessToken(token, now), true);
    assert.equal(auth.readSessionUserId(token, now), "user-123");
    assert.equal(auth.verifyAccessToken(token, now + 8 * 60 * 60 * 1000), false);
    assert.equal(auth.verifyAccessToken(`${token}x`, now), false);
    assert.equal(auth.verifyAccessToken("not-a-token", now), false);
  } finally {
    if (previousPassword === undefined) delete process.env.ORANGECOMEDY_ACCESS_PASSWORD;
    else process.env.ORANGECOMEDY_ACCESS_PASSWORD = previousPassword;
  }
});

test("password hashing verifies and rejects wrong secrets", () => {
  const hashed = password.hashPassword("correct-horse-battery-staple");
  assert.equal(password.verifyPassword("correct-horse-battery-staple", hashed), true);
  assert.equal(password.verifyPassword("wrong-password-value", hashed), false);
});

test("role permissions match team commercial matrix", () => {
  assert.equal(teamTypes.roleHasPermission("viewer", "read"), true);
  assert.equal(teamTypes.roleHasPermission("viewer", "generate"), false);
  assert.equal(teamTypes.roleHasPermission("editor", "generate"), true);
  assert.equal(teamTypes.roleHasPermission("editor", "manage_team"), false);
  assert.equal(teamTypes.roleHasPermission("admin", "manage_budget"), true);
  assert.equal(teamTypes.roleHasPermission("owner", "manage_team"), true);
});
