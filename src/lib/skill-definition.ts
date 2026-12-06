import type { BuiltinSkillRole, CreativeSkillId } from "./skill-catalog";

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
  source: "builtin" | "custom" | "matched";
  /** Present for first-party builtins: module core vs curated specialist. */
  role?: BuiltinSkillRole;
  /**
   * Legacy UI flag. Under context matching, builtins are all available;
   * matched bundles set this true when returned from resolveMatchedSkill.
   */
  active: boolean;
  /** Skills composed into this prompt (core first, then specialists). */
  matchedSkillIds?: string[];
  /** Human-readable match reasons for UI / job detail (verifiable). */
  matchReasons?: Array<{ skillId: string; reason: string }>;
}
