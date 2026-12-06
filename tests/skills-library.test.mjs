import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

test("builtin library lists all skills without exclusive stage activation", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-skills-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const catalog = await loadTypeScriptModule("src/lib/skill-catalog.ts");
    const matchModule = await loadTypeScriptModule("src/lib/skill-match.ts", {
      "@/lib/skill-catalog": catalog,
    });
    const skills = await loadTypeScriptModule("src/lib/skills.ts", {
      "@/lib/database": repository,
      "@/lib/skill-catalog": catalog,
      "@/lib/skill-definition": await loadTypeScriptModule("src/lib/skill-definition.ts", {
        "@/lib/skill-catalog": catalog,
      }),
      "@/lib/skill-match": matchModule,
    });

    assert.equal(catalog.creativeSkills.length, 5);
    assert.equal(catalog.builtinSkillLibrary.length, 14);

    const listed = skills.listCreativeSkills();
    const builtins = listed.filter((skill) => skill.source === "builtin");
    assert.equal(builtins.length, 14);
    assert.equal(
      builtins.every((skill) => skill.active === false),
      true,
      "library listing should not mark exclusive actives",
    );

    skills.createCustomSkill({
      stageId: "story-architecture",
      name: "本地开发偏好",
      agent: "自定义制片",
      description: "测试自定义",
      instructions: "偏好更强的冷开场。",
    });
    const afterCustom = skills.listCreativeSkills();
    assert.equal(afterCustom.filter((skill) => skill.source === "custom").length, 1);

    const matched = skills.resolveMatchedSkill({
      stageId: "story-architecture",
      purpose: "chat",
      text: "帮我定立意和主题",
      episodeCount: 1,
    });
    assert.equal(matched.id, "story-architecture");
    assert.ok(matched.matchedSkillIds.includes("story-architecture"));
    assert.ok(matched.matchedSkillIds.includes("oc-premise-theme"));
    assert.match(matched.instructions, /冷开场/);
    assert.match(matched.instructions, /立意与前提|前提/);

    // activate remains a no-op compatibility shim
    skills.activateCreativeSkill("oc-premise-theme");
    const stillListed = skills.listCreativeSkills();
    assert.equal(stillListed.find((skill) => skill.id === "oc-premise-theme")?.active, false);
  } finally {
    repository?.db.close();
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
