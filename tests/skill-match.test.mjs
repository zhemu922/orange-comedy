import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const catalog = await loadTypeScriptModule("src/lib/skill-catalog.ts");
const matchModule = await loadTypeScriptModule("src/lib/skill-match.ts", {
  "@/lib/skill-catalog": catalog,
});

test("match always keeps stage core and overlays specialists by signal", () => {
  const bare = matchModule.matchCreativeSkills({ stageId: "screenwriting" });
  assert.equal(bare.coreSkillId, "screenwriting");
  assert.deepEqual(bare.matchedSkillIds, ["screenwriting"]);

  const dialogue = matchModule.matchCreativeSkills({
    stageId: "screenwriting",
    purpose: "chat",
    text: "请重写这段对白，让潜台词更强",
  });
  assert.equal(dialogue.matchedSkillIds[0], "screenwriting");
  assert.ok(dialogue.specialistIds.includes("oc-dialogue"));
  assert.ok(dialogue.specialistIds.length <= 2);

  const still = matchModule.matchCreativeSkills({
    stageId: "storyboard",
    purpose: "field-revision",
    field: "still",
    text: "首帧提示词",
  });
  assert.ok(still.matchedSkillIds.includes("storyboard"));
  assert.ok(still.specialistIds.includes("oc-still-frame"));

  const series = matchModule.matchCreativeSkills({
    stageId: "story-architecture",
    purpose: "pipeline",
    episodeCount: 24,
  });
  assert.ok(series.specialistIds.includes("oc-series-engine"));
});

test("pipeline composition keeps core timeline contract when specialists match", async () => {
  const dataDirectory = await mkdtemp(join(tmpdir(), "orange-comedy-skill-match-"));
  const previousDataDirectory = process.env.ORANGECOMEDY_DATA_DIR;
  process.env.ORANGECOMEDY_DATA_DIR = dataDirectory;
  let repository;
  try {
    repository = await loadTypeScriptModule("src/lib/database.ts");
    const skills = await loadTypeScriptModule("src/lib/skills.ts", {
      "@/lib/database": repository,
      "@/lib/skill-catalog": catalog,
      "@/lib/skill-definition": await loadTypeScriptModule("src/lib/skill-definition.ts", {
        "@/lib/skill-catalog": catalog,
      }),
      "@/lib/skill-match": matchModule,
    });

    const resolved = skills.resolveMatchedSkill({
      stageId: "screenwriting",
      purpose: "pipeline",
      field: "script",
      episodeCount: 12,
      text: "对白要有潜台词",
    });
    assert.equal(resolved.id, "screenwriting");
    assert.equal(resolved.source, "matched");
    assert.ok(resolved.matchedSkillIds.includes("screenwriting"));
    assert.ok(resolved.matchedSkillIds.includes("oc-dialogue"));
    assert.match(resolved.instructions, /强制时间轴|时间轴/);
    assert.match(resolved.instructions, /对白/);
    assert.match(resolved.baseInstructions ?? "", /阶段核心/);
  } finally {
    repository?.db.close();
    if (previousDataDirectory === undefined) delete process.env.ORANGECOMEDY_DATA_DIR;
    else process.env.ORANGECOMEDY_DATA_DIR = previousDataDirectory;
    await rm(dataDirectory, { recursive: true, force: true });
  }
});
