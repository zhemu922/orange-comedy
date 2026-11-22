export const creativeSkills = [
  {
    id: "story-architecture",
    name: "短剧开发",
    agent: "制片人 / 故事架构师",
    description:
      "来自上游短剧开发 Skill：把创作者意图落成故事引擎、系列走向、分集地图和可追溯的创作契约。",
    file: "upstream/drama-skills/short-drama-develop/SKILL.md",
    upstream: "zenstory-ai/drama-skills",
    license: "MIT",
  },
  {
    id: "screenwriting",
    name: "短剧写作",
    agent: "短剧编剧",
    description:
      "来自上游短剧写作 Skill：按场景因果、人物行动、对白潜台词和真实表演时长写可拍单集剧本。",
    file: "upstream/drama-skills/short-drama-write/SKILL.md",
    upstream: "zenstory-ai/drama-skills",
    license: "MIT",
  },
  {
    id: "character-design",
    name: "短剧资产与角色",
    agent: "角色视觉设计师",
    description:
      "来自上游资产 Skill：建立角色、场景、道具的稳定身份、变体和镜头状态，服务跨镜连续性。",
    file: "upstream/drama-skills/short-drama-assets/SKILL.md",
    upstream: "zenstory-ai/drama-skills",
    license: "MIT",
  },
  {
    id: "storyboard",
    name: "短剧分镜与冻结关键帧",
    agent: "分镜导演",
    description:
      "来自上游分镜 Skill：明确镜头职责、空间连续性、起点动作终点和可冻结的关键帧提示词。",
    file: "upstream/drama-skills/short-drama-storyboard/SKILL.md",
    upstream: "zenstory-ai/drama-skills",
    license: "MIT",
  },
  {
    id: "continuity-review",
    name: "短剧审查与质检",
    agent: "连续性编辑 / 审稿人",
    description:
      "来自上游审查 Skill：基于证据检查故事、剧本、资产、分镜和提示词的因果、连续性与生产就绪度。",
    file: "upstream/drama-skills/short-drama-review/SKILL.md",
    upstream: "zenstory-ai/drama-skills",
    license: "MIT",
  },
] as const;

export type CreativeSkillId = (typeof creativeSkills)[number]["id"];

// Reference list shown in the Skill workspace so upstream methods and unsupported
// capabilities are visible to users instead of being buried in prompt files.
export const upstreamSkillReuse = [
  {
    id: "short-drama",
    name: "短剧项目路由",
    integrated: true,
    area: "贯穿现有五个创作模块",
    detail: "上游项目路由保留为参考；当前应用由本地任务管线承接状态和持久化。",
  },
  {
    id: "short-drama-develop",
    name: "短剧开发（原文）",
    integrated: true,
    area: "故事架构",
    detail: "已直接加载 MIT 上游 SKILL.md，并补充 series-engine 与 series-structure 方法。",
  },
  {
    id: "short-drama-write",
    name: "短剧写作（原文）",
    integrated: true,
    area: "剧本创作",
    detail: "已直接加载 MIT 上游 SKILL.md，并补充结构、场景、对白和中国电视剧作法。",
  },
  {
    id: "short-drama-assets",
    name: "资产与角色（原文）",
    integrated: true,
    area: "角色 / 分镜",
    detail: "已直接加载 MIT 上游资产 Skill，保持角色、场景、道具和镜头状态连续。",
  },
  {
    id: "short-drama-image-prompts",
    name: "图像提示词",
    integrated: true,
    area: "分镜创作",
    detail: "上游图像提示词 Skill 已随仓库保留，当前由分镜阶段引用其静帧原则。",
  },
  {
    id: "short-drama-storyboard",
    name: "分镜设计（原文）",
    integrated: true,
    area: "分镜创作",
    detail: "已直接加载 MIT 上游分镜 Skill，生成镜头职责、起点动作终点与冻结关键帧。",
  },
  {
    id: "short-drama-video-prompts",
    name: "视频提示词",
    integrated: true,
    area: "分镜创作",
    detail: "上游视频提示词 Skill 已随仓库保留，当前与静态关键帧字段分开使用。",
  },
  {
    id: "short-drama-produce",
    name: "制作流程",
    integrated: true,
    area: "生成管线",
    detail: "上游制作 Skill 作为流程参考，本地管线负责真实模型调用、检查点和恢复。",
  },
  {
    id: "short-drama-review",
    name: "审查与质检（原文）",
    integrated: true,
    area: "连续性审稿",
    detail: "已直接加载 MIT 上游审查 Skill，基于证据检查因果、连续性和生产就绪度。",
  },
  {
    id: "screenwriting-skills",
    name: "screenwriting-skills（26 项）",
    integrated: true,
    area: "故事 / 剧本增强",
    detail:
      "MIT 上游编剧库已完整保留；工作流、系列引擎、结构、场景、对白和中国系列方法按阶段引用。",
  },
  {
    id: "short-drama-novel-analyze",
    name: "小说拆解",
    integrated: false,
    area: "尚无全文导入",
    detail: "聊天中提供的文本会区分事实、推断和改编；全文解析、分块索引尚未接入。",
  },
  {
    id: "short-drama-breakdown",
    name: "剧本 / 媒体拆解",
    integrated: false,
    area: "尚无独立拆解工具",
    detail: "当前只检查本项目生成的剧本与分镜，未提供 PDF、剧本文件或视频拆解入口。",
  },
  {
    id: "short-drama-edit",
    name: "时间线剪辑",
    integrated: false,
    area: "尚无交互式剪辑器",
    detail: "项目可合成视频片段，但没有时间线、字幕和音轨编辑工作台。",
  },
] as const;
