export const creativeSkills = [
  { id: "story-architecture", name: "短剧故事架构", agent: "制片人 / 故事架构师", description: "提炼创作者约束，建立可持续的故事引擎、分集因果与伏笔回收。", file: "story-architecture.md" },
  { id: "screenwriting", name: "竖屏短剧编剧", agent: "短剧编剧", description: "把分集目标写成有场景变化、可表演动作和角色化对白的剧本。", file: "screenwriting.md" },
  { id: "character-design", name: "角色视觉合同", agent: "角色视觉设计师", description: "区分稳定身份、剧情造型变体与镜头状态，保持角色和道具连续。", file: "character-design.md" },
  { id: "storyboard", name: "镜头分解与提示词", agent: "分镜导演", description: "让镜头可追溯剧本；为静帧关键画面与连续视频动作分别编写提示。", file: "storyboard.md" },
  { id: "continuity-review", name: "连续性与可拍性审稿", agent: "连续性编辑 / 审稿人", description: "以输入证据检查因果、制作可行性、镜头覆盖和生成提示的一致性。", file: "continuity-review.md" },
] as const;

export type CreativeSkillId = (typeof creativeSkills)[number]["id"];

// Reference list shown in the Skill workspace so upstream methods and unsupported
// capabilities are visible to users instead of being buried in prompt files.
export const upstreamSkillReuse = [
  { id: "short-drama", name: "短剧项目路由", integrated: true, area: "贯穿现有五个创作模块", detail: "按故事、剧本、角色、分镜和审稿阶段组织职责。" },
  { id: "short-drama-develop", name: "故事开发", integrated: true, area: "故事架构", detail: "创作者约束、故事引擎、逐集因果和伏笔回收。" },
  { id: "short-drama-write", name: "短剧编剧", integrated: true, area: "剧本创作", detail: "可表演动作、场景变化、对白目的和实际时长。" },
  { id: "short-drama-assets", name: "资产与连续性", integrated: true, area: "角色 / 分镜", detail: "身份合同、造型变体、镜头状态、道具归属及参考素材状态。" },
  { id: "short-drama-image-prompts", name: "图像提示词", integrated: true, area: "分镜创作", detail: "静态关键帧单独描述主体、姿势、构图、场景和光线。" },
  { id: "short-drama-storyboard", name: "分镜设计", integrated: true, area: "分镜创作", detail: "镜头作用、剧本依据、动作状态、交接、构图和时长。" },
  { id: "short-drama-video-prompts", name: "视频提示词", integrated: true, area: "分镜创作", detail: "一个镜头一段连续动作，明确起始、动作、结果和结束状态。" },
  { id: "short-drama-produce", name: "制作流程", integrated: true, area: "生成管线", detail: "逐阶段记录调用与进度，并及时保存已完成的创作结果。" },
  { id: "short-drama-review", name: "审稿与质检", integrated: true, area: "连续性审稿", detail: "以输入证据检查因果、可拍性、镜头覆盖和提示词一致性。" },
  { id: "short-drama-novel-analyze", name: "小说拆解", integrated: false, area: "尚无全文导入", detail: "聊天中提供的文本会区分事实、推断和改编；全文解析、分块索引尚未接入。" },
  { id: "short-drama-breakdown", name: "剧本 / 媒体拆解", integrated: false, area: "尚无独立拆解工具", detail: "当前只检查本项目生成的剧本与分镜，未提供 PDF、剧本文件或视频拆解入口。" },
  { id: "short-drama-edit", name: "时间线剪辑", integrated: false, area: "尚无交互式剪辑器", detail: "项目可合成视频片段，但没有时间线、字幕和音轨编辑工作台。" },
] as const;
