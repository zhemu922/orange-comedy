import "server-only";

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { db } from "./database";
import {
  builtinSkillLibrary,
  creativeSkills,
  getBuiltinSkillEntry,
  getCoreBuiltinForStage,
  type BuiltinSkillId,
  type CreativeSkillId,
} from "./skill-catalog";
import type { SkillDefinition } from "./skill-definition";
import {
  describeSkillMatch,
  matchCreativeSkills,
  type SkillMatchContext,
  type SkillMatchResult,
} from "./skill-match";

export { creativeSkills, builtinSkillLibrary };
export { matchCreativeSkills, describeSkillMatch };
export type { CreativeSkillId, BuiltinSkillId };
export type { SkillDefinition } from "./skill-definition";
export type { SkillMatchContext, SkillMatchResult, SkillMatchPurpose } from "./skill-match";

type CustomSkillRow = {
  id: string;
  stage_id: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  instructions: string;
  active: number;
};

function readSkillBody(relativeFile: string): string {
  return readFileSync(join(process.cwd(), "skills", relativeFile), "utf8");
}

function productionContract(): string {
  return readFileSync(join(process.cwd(), "skills", "production-contract.md"), "utf8");
}

/** Core or specialist file only (no contract) — used when composing. */
function builtinBodyForId(id: string): string {
  const entry = getBuiltinSkillEntry(id);
  if (!entry) throw new Error(`未知内置 Skill: ${id}`);
  return readSkillBody(entry.file);
}

function withContract(body: string): string {
  return `${productionContract()}\n\n---\n\n${body}`;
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

function listCustomRowsForStage(stageId: CreativeSkillId): CustomSkillRow[] {
  return db
    .prepare(
      "SELECT id, stage_id, name, agent, description, instructions, active FROM custom_skills WHERE stage_id = ? ORDER BY updated_at DESC",
    )
    .all(stageId) as CustomSkillRow[];
}

function latestCustomForStage(stageId: CreativeSkillId): CustomSkillRow | undefined {
  return listCustomRowsForStage(stageId)[0];
}

const customFromRow = (row: CustomSkillRow): SkillDefinition => {
  const core = getCoreBuiltinForStage(row.stage_id);
  const baseInstructions = withContract(builtinBodyForId(core.id));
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
    active: false,
  };
};

function builtinFromEntry(entry: (typeof builtinSkillLibrary)[number]): SkillDefinition {
  const baseInstructions = withContract(builtinBodyForId(entry.id));
  return {
    id: entry.id,
    stageId: entry.stageId,
    name: entry.name,
    agent: entry.agent,
    description: entry.description,
    instructions: baseInstructions,
    baseInstructions,
    customInstructions: "",
    source: "builtin",
    role: entry.role,
    active: false,
  };
}

function composeMatchedInstructions(
  match: SkillMatchResult,
  custom: CustomSkillRow | undefined,
): { instructions: string; baseInstructions: string; customInstructions: string } {
  const sections: string[] = [productionContract()];
  for (const skillId of match.matchedSkillIds) {
    const entry = getBuiltinSkillEntry(skillId);
    if (!entry) continue;
    const label = entry.role === "core" ? "阶段核心" : "匹配专项";
    sections.push(`---\n\n## ${label}：${entry.name}\n\n${builtinBodyForId(skillId)}`);
  }
  const baseInstructions = sections.join("\n\n");
  const customInstructions = custom?.instructions?.trim() ?? "";
  return {
    baseInstructions,
    customInstructions,
    instructions: effectiveInstructions(baseInstructions, customInstructions),
  };
}

/**
 * Context-aware skill resolution: stage core + matched specialists + optional custom overlay.
 * Never replaces the core with a specialist alone.
 */
export function resolveMatchedSkill(context: SkillMatchContext): SkillDefinition {
  const match = matchCreativeSkills(context);
  const core = getCoreBuiltinForStage(context.stageId);
  const specialists = match.specialistIds
    .map((id) => getBuiltinSkillEntry(id))
    .filter(Boolean) as Array<(typeof builtinSkillLibrary)[number]>;
  const custom = latestCustomForStage(context.stageId);
  const composed = composeMatchedInstructions(match, custom);

  const specialistNames = specialists.map((item) => item.name);
  const name =
    specialistNames.length > 0 ? `${core.name} · ${specialistNames.join(" / ")}` : core.name;
  const agent =
    specialistNames.length > 0
      ? `${core.agent}（匹配：${specialistNames.join("、")}）`
      : core.agent;

  return {
    id: core.id,
    stageId: context.stageId,
    name,
    agent,
    description: describeSkillMatch(match),
    instructions: composed.instructions,
    baseInstructions: composed.baseInstructions,
    customInstructions: composed.customInstructions,
    source: "matched",
    role: "core",
    active: true,
    matchedSkillIds: match.matchedSkillIds,
    matchReasons: match.reasons,
  };
}

/** List all library skills. `active` is unused for exclusive stage locking. */
export function listCreativeSkills(): SkillDefinition[] {
  const custom = db
    .prepare(
      "SELECT id, stage_id, name, agent, description, instructions, active FROM custom_skills ORDER BY created_at DESC",
    )
    .all() as CustomSkillRow[];

  return [
    ...builtinSkillLibrary.map((entry) => builtinFromEntry(entry)),
    ...custom.map(customFromRow),
  ];
}

/**
 * Compatibility lookup:
 * - stage id → stage core only (no exclusive specialist swap)
 * - builtin id → that builtin body + contract
 * - custom id → custom overlay on stage core
 */
export function getCreativeSkill(id: string): SkillDefinition {
  const stage = creativeSkills.find((skill) => skill.id === id);
  if (stage) {
    // Bare stage lookup stays core-only; callers with task context must use resolveMatchedSkill.
    return resolveMatchedSkill({ stageId: stage.id });
  }

  const builtin = getBuiltinSkillEntry(id);
  if (builtin) return builtinFromEntry(builtin);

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
  db.prepare(
    `INSERT INTO custom_skills (id, stage_id, name, agent, description, instructions, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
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
  const existing = db.prepare("SELECT id FROM custom_skills WHERE id = ?").get(id) as
    | { id: string }
    | undefined;
  if (!existing) throw new Error("自定义 Skill 不存在。");
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE custom_skills SET stage_id = ?, name = ?, agent = ?, description = ?, instructions = ?, active = 0, updated_at = ? WHERE id = ?`,
  ).run(input.stageId, input.name, input.agent, input.description, input.instructions, now, id);
}

/**
 * Deprecated exclusive activation. Kept for API compatibility; matching ignores it.
 * Prefer context matching via resolveMatchedSkill.
 */
export function activateCreativeSkill(_id: string): void {
  // No-op: pipeline and chat resolve skills from context instead of a single active slot.
}

export function deleteCustomSkill(id: string): void {
  const result = db.prepare("DELETE FROM custom_skills WHERE id = ?").run(id);
  if (result.changes === 0) throw new Error("自定义 Skill 不存在。");
}
