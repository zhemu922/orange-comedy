import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const validation = await loadTypeScriptModule("src/lib/request-validation.ts");

test("login parser accepts username/password and password-only owner fallback", () => {
  const full = validation.parseLoginInput({
    username: "editor1",
    password: "twelve-chars-min",
  });
  assert.equal(full.ok, true);
  if (full.ok) {
    assert.equal(full.data.username, "editor1");
    assert.equal(full.data.password, "twelve-chars-min");
  }

  const legacy = validation.parseLoginInput({ password: "twelve-chars-min" });
  assert.equal(legacy.ok, true);
  if (legacy.ok) assert.equal(legacy.data.username, "owner");
});

test("team member create parser rejects short passwords and invalid roles", () => {
  const bad = validation.parseTeamMemberCreateInput({
    username: "ed",
    password: "short",
    role: "owner",
  });
  assert.equal(bad.ok, false);

  const ok = validation.parseTeamMemberCreateInput({
    username: "editor01",
    password: "twelve-chars-min",
    role: "editor",
    monthlyLimitCents: 1200,
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.role, "editor");
    assert.equal(ok.data.monthlyLimitCents, 1200);
  }
});
