import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";

export type SkillDraft = Pick<
  SkillDefinition,
  "id" | "stageId" | "name" | "agent" | "description" | "instructions"
>;

export type SkillStage = (typeof creativeSkills)[number];
