import {
  getCoreBuiltinForStage,
  listBuiltinsForStage,
  type CreativeSkillId,
} from "./skill-catalog";

export type SkillMatchPurpose = "pipeline" | "chat" | "field-revision";

export type SkillMatchContext = {
  stageId: CreativeSkillId;
  purpose?: SkillMatchPurpose;
  /** Field or asset hint: script, dialogue, still, video, storyBible, character, etc. */
  field?: string;
  assetKind?: string;
  episodeCount?: number;
  /** User or task text used for keyword signals. */
  text?: string;
};

export type SkillMatchReason = {
  skillId: string;
  reason: string;
};

export type SkillMatchResult = {
  stageId: CreativeSkillId;
  coreSkillId: string;
  matchedSkillIds: string[];
  specialistIds: string[];
  reasons: SkillMatchReason[];
};

const MAX_SPECIALISTS = 2;

function normalizeText(value: string | undefined): string {
  return (value ?? "").toLowerCase();
}

function includesAny(haystack: string, needles: string[]): boolean {
  return needles.some((needle) => haystack.includes(needle.toLowerCase()));
}

function fieldHint(context: SkillMatchContext): string {
  return normalizeText([context.field, context.assetKind].filter(Boolean).join(" "));
}

/**
 * Deterministic skill matching: stage core is always first; specialists overlay by signal.
 * Never replaces the core. Caps specialists to keep prompts bounded.
 */
export function matchCreativeSkills(context: SkillMatchContext): SkillMatchResult {
  const core = getCoreBuiltinForStage(context.stageId);
  const text = normalizeText(context.text);
  const field = fieldHint(context);
  const combined = `${text} ${field}`;
  const episodeCount = context.episodeCount ?? 1;
  const reasons: SkillMatchReason[] = [
    {
      skillId: core.id,
      reason: "阶段核心基线（JSON/字段合同与质量门槛）",
    },
  ];
  const specialistIds: string[] = [];

  const pushSpecialist = (id: string, reason: string) => {
    if (specialistIds.includes(id) || specialistIds.length >= MAX_SPECIALISTS) return;
    const entry = listBuiltinsForStage(context.stageId).find((skill) => skill.id === id);
    if (!entry || entry.role !== "specialist") return;
    specialistIds.push(id);
    reasons.push({ skillId: id, reason });
  };

  if (context.stageId === "story-architecture") {
    if (
      episodeCount > 1 ||
      includesAny(combined, ["连载", "多集", "系列", "分集", "季", "series", "episode"])
    ) {
      pushSpecialist("oc-series-engine", "多集/连载信号 → 系列引擎");
    }
    if (
      includesAny(combined, [
        "立意",
        "前提",
        "主题",
        "logline",
        "点子",
        "premise",
        "theme",
        "storybible",
        "story_bible",
      ]) ||
      field.includes("storybible") ||
      field.includes("story_bible") ||
      field.includes("direction")
    ) {
      pushSpecialist("oc-premise-theme", "立意/前提/主题信号");
    }
    if (
      includesAny(combined, [
        "人物",
        "冲突",
        "对手",
        "角色",
        "动机",
        "character",
        "conflict",
        "antagonist",
      ])
    ) {
      pushSpecialist("oc-character-conflict", "人物/冲突信号");
    }
    if (
      includesAny(combined, [
        "题材",
        "类型",
        "钩子",
        "开场",
        "悬念",
        "爽点",
        "genre",
        "hook",
        "cliffhanger",
      ])
    ) {
      pushSpecialist("oc-genre-hooks", "题材/钩子信号");
    }
    if (context.purpose === "pipeline" && episodeCount > 1 && specialistIds.length === 0) {
      pushSpecialist("oc-series-engine", "管线多集项目默认叠加系列引擎");
    }
  }

  if (context.stageId === "screenwriting") {
    if (
      includesAny(combined, [
        "对白",
        "台词",
        "旁白",
        "口吻",
        "气泡",
        "漫剧",
        "dialogue",
        "line",
        "vo",
        "os",
      ]) ||
      field.includes("dialogue") ||
      field.includes("script")
    ) {
      pushSpecialist("oc-dialogue", "对白/台词信号");
    }
    if (
      includesAny(combined, ["场景", "对抗", "价值转折", "场次", "scene", "beat sheet"]) ||
      field.includes("scene")
    ) {
      pushSpecialist("oc-scene-craft", "场景/对抗信号");
    }
    if (
      episodeCount > 1 ||
      includesAny(combined, ["节拍", "结构", "中点", "高潮", "beat", "structure", "act"])
    ) {
      pushSpecialist("oc-story-beats", "节拍/结构或连载信号");
    }
    if (context.purpose === "pipeline" && specialistIds.length === 0) {
      pushSpecialist("oc-dialogue", "管线写作默认强化对白行动");
      pushSpecialist("oc-scene-craft", "管线写作默认强化场景转折");
    }
  }

  if (context.stageId === "storyboard") {
    if (
      includesAny(combined, [
        "静帧",
        "首帧",
        "冻结",
        "画格",
        "分格",
        "still",
        "keyframe",
        "image prompt",
      ]) ||
      field.includes("still") ||
      field.includes("image") ||
      field.includes("keyframe")
    ) {
      pushSpecialist("oc-still-frame", "静帧/首帧字段信号");
    }
    if (
      includesAny(combined, ["视频", "运镜", "动态", "动镜", "video", "camera", "motion"]) ||
      field.includes("video") ||
      field.includes("camera") ||
      field.includes("motion")
    ) {
      pushSpecialist("oc-video-prompt", "视频/运镜字段信号");
    }
    if (context.purpose === "pipeline" && specialistIds.length === 0) {
      pushSpecialist("oc-still-frame", "管线分镜默认叠加静帧规则");
      pushSpecialist("oc-video-prompt", "管线分镜默认叠加视频字段规则");
    }
  }

  if (context.stageId === "character-design") {
    // Core only unless future specialists land; keep reasons honest.
  }

  if (context.stageId === "continuity-review") {
    // Core only.
  }

  return {
    stageId: context.stageId,
    coreSkillId: core.id,
    matchedSkillIds: [core.id, ...specialistIds],
    specialistIds,
    reasons,
  };
}

export function describeSkillMatch(result: SkillMatchResult): string {
  if (result.specialistIds.length === 0) {
    return `已匹配阶段核心「${result.coreSkillId}」`;
  }
  return `已匹配 ${result.matchedSkillIds.length} 份 Skill：${result.matchedSkillIds.join(" + ")}`;
}
