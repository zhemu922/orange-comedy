/**
 * Workflow stages (制作链路 5 模块) vs first-party builtin library (核心 + 专项).
 * Curation rationale: skills/orangecomedy/CURATION.md
 */

export const creativeSkills = [
  {
    id: "story-architecture",
    name: "漫剧开发",
    agent: "制片人 / 故事架构师",
    description: "把创作者意图落成故事引擎、分集脉络与创作底线，服务项目指定篇幅与画幅的漫剧字段。",
    file: "orangecomedy/story-architecture/SKILL.md",
  },
  {
    id: "screenwriting",
    name: "漫剧写作",
    agent: "漫剧编剧",
    description:
      "把集纲写成可表演的时间轴剧本：可见动作、对白行动与首尾相接的段落，兼顾气泡阅读节奏。",
    file: "orangecomedy/screenwriting/SKILL.md",
  },
  {
    id: "character-design",
    name: "漫剧资产与角色",
    agent: "角色视觉设计师",
    description: "提炼人物、造型、场景与道具的稳定身份与本集状态，服务跨画格/镜头连戏。",
    file: "orangecomedy/character-design/SKILL.md",
  },
  {
    id: "storyboard",
    name: "漫剧分镜",
    agent: "分镜导演",
    description: "拆出画面职责、起点动作终点与静帧提示词，并与动态/视频提示字段分离。",
    file: "orangecomedy/storyboard/SKILL.md",
  },
  {
    id: "continuity-review",
    name: "审查与质检",
    agent: "连续性编辑 / 审稿人",
    description: "按证据开具审查问题单，区分硬伤与工艺建议，路由回对应制作阶段。",
    file: "orangecomedy/continuity-review/SKILL.md",
  },
] as const;

export type CreativeSkillId = (typeof creativeSkills)[number]["id"];

export type BuiltinSkillRole = "core" | "specialist";

export const builtinSkillLibrary = [
  {
    id: "story-architecture",
    stageId: "story-architecture",
    name: "漫剧开发",
    agent: "制片人 / 故事架构师",
    description: "故事引擎、分集脉络与创作底线；模块默认核心。",
    file: "orangecomedy/story-architecture/SKILL.md",
    role: "core",
  },
  {
    id: "oc-premise-theme",
    stageId: "story-architecture",
    name: "立意与前提",
    agent: "立意与前提顾问",
    description: "把点子收成可检验前提、主题对立与 logline。",
    file: "orangecomedy/story-architecture/premise-theme.md",
    role: "specialist",
  },
  {
    id: "oc-character-conflict",
    stageId: "story-architecture",
    name: "人物与冲突",
    agent: "人物与冲突设计师",
    description: "主角/对手维度、欲望对抗与人物网。",
    file: "orangecomedy/story-architecture/character-conflict.md",
    role: "specialist",
  },
  {
    id: "oc-series-engine",
    stageId: "story-architecture",
    name: "系列引擎",
    agent: "系列引擎顾问",
    description: "判断能否连载，设计可重复模式与分集交接。",
    file: "orangecomedy/story-architecture/series-engine.md",
    role: "specialist",
  },
  {
    id: "oc-genre-hooks",
    stageId: "story-architecture",
    name: "题材与钩子",
    agent: "题材与钩子顾问",
    description: "按题材选开场钩子与阻力，并按漫剧篇幅安排悬念与兑现。",
    file: "orangecomedy/story-architecture/genre-hooks.md",
    role: "specialist",
  },
  {
    id: "screenwriting",
    stageId: "screenwriting",
    name: "漫剧写作",
    agent: "漫剧编剧",
    description: "时间轴剧本：可见动作、对白行动与段落节奏；模块默认核心。",
    file: "orangecomedy/screenwriting/SKILL.md",
    role: "core",
  },
  {
    id: "oc-dialogue",
    stageId: "screenwriting",
    name: "对白",
    agent: "对白顾问",
    description: "对白即行动与潜台词，兼顾气泡文字与阅读节奏。",
    file: "orangecomedy/screenwriting/dialogue.md",
    role: "specialist",
  },
  {
    id: "oc-scene-craft",
    stageId: "screenwriting",
    name: "场景",
    agent: "场景顾问",
    description: "每个场景推进关系、信息或处境，并转化成画面节奏。",
    file: "orangecomedy/screenwriting/scene-craft.md",
    role: "specialist",
  },
  {
    id: "oc-story-beats",
    stageId: "screenwriting",
    name: "节拍",
    agent: "节拍顾问",
    description: "按项目篇幅安排因果节拍，服务单集与连载。",
    file: "orangecomedy/screenwriting/story-beats.md",
    role: "specialist",
  },
  {
    id: "character-design",
    stageId: "character-design",
    name: "漫剧资产与角色",
    agent: "角色视觉设计师",
    description: "人物、造型、场景与道具的稳定身份与本集状态。",
    file: "orangecomedy/character-design/SKILL.md",
    role: "core",
  },
  {
    id: "storyboard",
    stageId: "storyboard",
    name: "漫剧分镜",
    agent: "分镜导演",
    description: "画面职责、连戏、起止状态与镜号规则；模块默认核心。",
    file: "orangecomedy/storyboard/SKILL.md",
    role: "core",
  },
  {
    id: "oc-still-frame",
    stageId: "storyboard",
    name: "静帧提示词",
    agent: "静帧提示词顾问",
    description: "单幅只定格一个时刻；视频首帧锁定起点瞬间。",
    file: "orangecomedy/storyboard/still-frame.md",
    role: "specialist",
  },
  {
    id: "oc-video-prompt",
    stageId: "storyboard",
    name: "动态提示词",
    agent: "动态提示词顾问",
    description: "只写本镜动态与运镜；与静帧冲突时回到剧情核对。",
    file: "orangecomedy/storyboard/video-prompt.md",
    role: "specialist",
  },
  {
    id: "continuity-review",
    stageId: "continuity-review",
    name: "审查与质检",
    agent: "连续性编辑 / 审稿人",
    description: "按证据开具审查问题单，区分硬伤与工艺建议。",
    file: "orangecomedy/continuity-review/SKILL.md",
    role: "core",
  },
] as const satisfies ReadonlyArray<{
  id: string;
  stageId: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  file: string;
  role: BuiltinSkillRole;
}>;

export type BuiltinSkillId = (typeof builtinSkillLibrary)[number]["id"];

export function getBuiltinSkillEntry(id: string) {
  return builtinSkillLibrary.find((skill) => skill.id === id);
}

export function getCoreBuiltinForStage(stageId: CreativeSkillId) {
  const core = builtinSkillLibrary.find(
    (skill) => skill.stageId === stageId && skill.role === "core",
  );
  if (!core) throw new Error(`缺少模块核心 Skill: ${stageId}`);
  return core;
}

export function listBuiltinsForStage(stageId: CreativeSkillId) {
  return builtinSkillLibrary.filter((skill) => skill.stageId === stageId);
}
