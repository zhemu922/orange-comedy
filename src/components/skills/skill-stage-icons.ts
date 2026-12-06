import type { CreativeSkillId } from "@/lib/skill-catalog";
import {
  Clapperboard,
  PenLine,
  ScanSearch,
  Shapes,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export const stageIcons: Record<CreativeSkillId, LucideIcon> = {
  "story-architecture": Clapperboard,
  screenwriting: PenLine,
  "character-design": UsersRound,
  storyboard: Shapes,
  "continuity-review": ScanSearch,
};
