import "server-only";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./database";
import { creativeSkills, type CreativeSkillId } from "./skill-catalog";

export { creativeSkills };
export type { CreativeSkillId };

export interface SkillDefinition {
  id: string;
  stageId: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  /** Effective instructions sent to the model. Built-in rules stay in force for custom Skills. */
  instructions: string;
  baseInstructions?: string;
  customInstructions?: string;
  source: "builtin" | "custom";
  active: boolean;
}

type CustomSkillRow = {
  id: string;
  stage_id: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  instructions: string;
  active: number;
};

const upstreamScreenwritingReferences: Partial<Record<CreativeSkillId, string[]>> = {
  "story-architecture": [
    "upstream/screenwriting-skills/skills/sw-workflow/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-series-engine-bible/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-series-structure/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-chinese-series-practice/SKILL.md",
  ],
  screenwriting: [
    "upstream/screenwriting-skills/skills/sw-story-structure/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-series-structure/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-scene-craft/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-dialogue/SKILL.md",
    "upstream/screenwriting-skills/skills/sw-chinese-series-practice/SKILL.md",
  ],
};

function builtinInstructions(id: CreativeSkillId): string {
  const skill = creativeSkills.find((item) => item.id === id);
  if (!skill) throw new Error(`未知创作 Skill 阶段: ${id}`);
  const skillsDir = join(process.cwd(), "skills");
  const productionContract = readFileSync(join(skillsDir, "production-contract.md"), "utf8");
  const stageInstructions = readFileSync(join(skillsDir, skill.file), "utf8");
  const references = (upstreamScreenwritingReferences[id] ?? [])
    .map((file) => {
      const source = readFileSync(join(skillsDir, file), "utf8");
      return `\n\n---\n\n【上游 MIT 编剧方法：${file.split("/").at(-2) ?? file}】\n${source}`;
    })
    .join("");
  return `${productionContract}\n\n---\n\n${stageInstructions}${references}`;
}

function effectiveInstructions(baseInstructions: string, customInstructions: string): string {
  const custom = customInstructions.trim();
  if (!custom) return baseInstructions;
  return [
    "【内置 Skill 基线：必须遵守】",
    baseInstructions,
    "【用户自定义补充：仅在与基线兼容时生效】",
    custom,
    "【指令优先级】当前阶段明确给出的任务范围和 JSON 输出结构优先；其次遵守内置 Skill 的质量、连续性与安全要求；最后应用不冲突的自定义补充。低优先级内容不得取消或覆盖高优先级规则。",
  ].join("\n\n");
}

const customFromRow = (row: CustomSkillRow): SkillDefinition => {
  const baseInstructions = builtinInstructions(row.stage_id);
  return {
    id: row.id,
    stageId: row.stage_id,
    name: row.name,
    agent: row.agent,
    description: row.description,
    instructions: effectiveInstructions(baseInstructions, row.instructions),
    baseInstructions,
    customInstructions: row.instructions,
    source: "custom",
    active: Boolean(row.active),
  };
};

function builtinSkill(id: CreativeSkillId, active: boolean): SkillDefinition {
  const skill = creativeSkills.find((item) => item.id === id);
  if (!skill) throw new Error(`未知创作 Skill 阶段: ${id}`);
  const baseInstructions = builtinInstructions(id);
  return {
    id: skill.id,
    stageId: skill.id,
    name: skill.name,
    agent: skill.agent,
    description: skill.description,
    instructions: baseInstructions,
    baseInstructions,
    customInstructions: "",
    source: "builtin",
    active,
  };
}

export function listCreativeSkills(): SkillDefinition[] {
  const custom = db
    .prepare(
      "SELECT id, stage_id, name, agent, description, instructions, active FROM custom_skills ORDER BY created_at DESC",
    )
    .all() as CustomSkillRow[];
  const activeStages = new Set(
    custom.filter((skill) => skill.active).map((skill) => skill.stage_id),
  );
  return [
    ...creativeSkills.map((skill) => builtinSkill(skill.id, !activeStages.has(skill.id))),
    ...custom.map(customFromRow),
  ];
}

export function getCreativeSkill(id: string): SkillDefinition {
  const stage = creativeSkills.find((skill) => skill.id === id);
  if (stage) {
    const custom = db
      .prepare(
        "SELECT id, stage_id, name, agent, description, instructions, active FROM custom_skills WHERE stage_id = ? AND active = 1 ORDER BY updated_at DESC LIMIT 1",
      )
      .get(stage.id) as CustomSkillRow | undefined;
    return custom ? customFromRow(custom) : builtinSkill(stage.id, true);
  }
  const custom = db
    .prepare(
      "SELECT id, stage_id, name, agent, description, instructions, active FROM custom_skills WHERE id = ?",
    )
    .get(id) as CustomSkillRow | undefined;
  if (!custom) throw new Error(`未知创作 Skill: ${id}`);
  return customFromRow(custom);
}

export function createCustomSkill(input: {
  stageId: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  instructions: string;
}): void {
  if (!creativeSkills.some((stage) => stage.id === input.stageId))
    throw new Error("请选择有效的工作流模块。");
  const id = `custom-${randomUUID()}`;
  const now = new Date().toISOString();
  const transaction = db.transaction(() => {
    db.prepare("UPDATE custom_skills SET active = 0, updated_at = ? WHERE stage_id = ?").run(
      now,
      input.stageId,
    );
    db.prepare(
      `INSERT INTO custom_skills (id, stage_id, name, agent, description, instructions, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    ).run(
      id,
      input.stageId,
      input.name,
      input.agent,
      input.description,
      input.instructions,
      now,
      now,
    );
  });
  transaction();
}

export function updateCustomSkill(
  id: string,
  input: {
    stageId: CreativeSkillId;
    name: string;
    agent: string;
    description: string;
    instructions: string;
  },
): void {
  if (!creativeSkills.some((stage) => stage.id === input.stageId))
    throw new Error("请选择有效的工作流模块。");
  const existing = db.prepare("SELECT stage_id, active FROM custom_skills WHERE id = ?").get(id) as
    | { stage_id: CreativeSkillId; active: number }
    | undefined;
  if (!existing) throw new Error("自定义 Skill 不存在。");
  const now = new Date().toISOString();
  const transaction = db.transaction(() => {
    if (existing.stage_id !== input.stageId)
      db.prepare("UPDATE custom_skills SET active = 0, updated_at = ? WHERE stage_id = ?").run(
        now,
        existing.stage_id,
      );
    db.prepare("UPDATE custom_skills SET active = 0, updated_at = ? WHERE stage_id = ?").run(
      now,
      input.stageId,
    );
    db.prepare(
      `UPDATE custom_skills SET stage_id = ?, name = ?, agent = ?, description = ?, instructions = ?, active = 1, updated_at = ? WHERE id = ?`,
    ).run(input.stageId, input.name, input.agent, input.description, input.instructions, now, id);
  });
  transaction();
}

export function activateCreativeSkill(id: string): void {
  const builtin = creativeSkills.find((skill) => skill.id === id);
  const custom = builtin
    ? null
    : (db.prepare("SELECT id, stage_id FROM custom_skills WHERE id = ?").get(id) as
        | { id: string; stage_id: CreativeSkillId }
        | undefined);
  const stageId = builtin?.id ?? custom?.stage_id;
  if (!stageId) throw new Error("找不到要启用的 Skill。");
  const now = new Date().toISOString();
  const transaction = db.transaction(() => {
    db.prepare("UPDATE custom_skills SET active = 0, updated_at = ? WHERE stage_id = ?").run(
      now,
      stageId,
    );
    if (custom)
      db.prepare("UPDATE custom_skills SET active = 1, updated_at = ? WHERE id = ?").run(
        now,
        custom.id,
      );
  });
  transaction();
}

export function deleteCustomSkill(id: string): void {
  const result = db.prepare("DELETE FROM custom_skills WHERE id = ?").run(id);
  if (result.changes === 0) throw new Error("自定义 Skill 不存在。");
}
