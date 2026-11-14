import "server-only";

import {
  createJob, getProject, replaceCharacters, replaceEpisodes, replaceShots,
  setJobProgress, updateProject,
} from "./database";
import { callAgent, isTextProviderConfigured, normalizeReview, normalizeScript, normalizeShots, normalizeStoryPlan, type PlannedShot, type StoryPlan } from "./agents";
import { getModelProfile } from "./model-settings";
import { creativeSkills, getCreativeSkill } from "./skills";
import { recordErrorLog } from "./error-logs";
import type { ProjectRecord, ReviewReport } from "./types";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const output = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      output[index] = await worker(items[index], index);
    }
  }));
  return output;
}

async function executeSkill<T>(jobId: string, stage: string, progress: number, skillId: Parameters<typeof getCreativeSkill>[0], instruction: string, input: unknown, model: NonNullable<ReturnType<typeof getModelProfile>>, selectedSkill?: ReturnType<typeof getCreativeSkill>): Promise<T> {
  const skill = selectedSkill ?? getCreativeSkill(skillId);
  if (!model.apiKey || !model.model) throw new Error("没有启用的文本模型；请先配置并启用服务后再运行。");
  const trace = {
    status: "running" as const, stage, progress, agentName: skill.agent, skillId: skill.id,
    toolName: "llm.chat.completions", provider: `${model.name} · ${model.model}`,
  };
  setJobProgress(jobId, { ...trace, message: `调用模型：${skill.name}`, detail: "已加载本地 Skill 指令；输入内容按当前项目生成。" });
  let lastStreamProgressAt = 0;
  let lastStreamActivityAt = 0;
  let receivedChars = 0;
  const activityIsRecent = () => Date.now() - lastStreamActivityAt < 45_000;
  const progressTimer = setInterval(() => setJobProgress(jobId, {
    ...trace,
    message: receivedChars || activityIsRecent() ? `模型正在处理：${skill.name}` : `等待模型首个响应片段：${skill.name}`,
    detail: receivedChars
      ? `已收到约 ${receivedChars.toLocaleString("zh-CN")} 个文本字符，SSE 仍在传输。`
      : activityIsRecent() ? "模型流仍有活动，可能正在进行推理；正文尚未开始输出。" : "请求已提交，正在等待模型流的首个响应事件。",
  }), 15_000);
  let result: T;
  try {
    result = await callAgent<T>(skill.agent, `${skill.instructions}\n\n本阶段额外要求：${instruction}`, input, model, {
      onProgress: (totalChars) => {
        receivedChars = totalChars;
        lastStreamActivityAt = Date.now();
        const now = Date.now();
        if (now - lastStreamProgressAt < 8_000) return;
        lastStreamProgressAt = now;
        setJobProgress(jobId, {
          ...trace,
          message: `模型正在生成：${skill.name}`,
          detail: `SSE 流式响应已接收约 ${receivedChars.toLocaleString("zh-CN")} 个字符，模型仍在生成。`,
        });
      },
      onActivity: () => { lastStreamActivityAt = Date.now(); },
    });
  } finally {
    clearInterval(progressTimer);
  }
  setJobProgress(jobId, { ...trace, message: `模型返回：${skill.name}`, detail: "收到模型输出并进入结构校验。" });
  return result;
}

function recordTool(jobId: string, stage: string, progress: number, toolName: string, message: string, detail: string) {
  setJobProgress(jobId, { status: "running", stage, progress, message, agentName: "OrangeComedy 工作流", toolName, provider: "SQLite 本地项目库", detail });
}

export async function runCreativePipeline(projectId: string, jobId: string): Promise<void> {
  const project = getProject(projectId);
  if (!project) throw new Error("项目不存在");
  try {
    const model = getModelProfile("text");
    if (!isTextProviderConfigured() || !model?.apiKey || !model.model) throw new Error("尚未启用文本模型；请先在「模型与工具」中配置并测试连接。");
    const activeSkills = new Map(creativeSkills.map((skill) => [skill.id, getCreativeSkill(skill.id)]));
    const projectForAgents = { ...project, generationMode: "ai" } as ProjectRecord;
    updateProject(projectId, { status: "generating", generationMode: "ai", review: null });

    setJobProgress(jobId, { status: "running", stage: "story_architect", progress: 5, message: "先建立故事圣经" });
    const foundationRaw = await executeSkill<Partial<StoryPlan>>(jobId, "story_architect", 7, "story-architecture",
      "本阶段只交付故事圣经，不写分集、角色卡、剧本或镜头。严格输出 {\"bible\":{\"logline\":\"...\",\"world\":\"...\",\"seasonArc\":\"...\",\"visualContract\":\"...\",\"audience\":\"...\"}}。logline 写主角、行动目标、主要阻力、失败代价和独特看点；world 写故事时空与可检验规则、限制和代价；seasonArc 写开局、主要升级、中段变化、终局选择和结果，必须能承接用户要求的集数与单集时长；visualContract 写角色识别、场景基调、色彩/光线和构图方向，避免用任何一部作品的专属画风替代原创设计；audience 描述观众期待的情绪体验。用输入中的用户事实，不把推测说成已确认。每项都写具体且可供后续模型使用。",
      { direction: project.direction, genre: project.genre, tone: project.tone, visualStyle: project.visualStyle, episodeCount: project.episodeCount, targetDuration: project.targetDuration, aspectRatio: project.aspectRatio },
      model, activeSkills.get("story-architecture"));
    const foundation = normalizeStoryPlan(foundationRaw, projectForAgents, { requireEpisodeOutlines: false, requireCharacters: false });
    const plan: StoryPlan = { ...foundation, episodes: [], characters: [] };
    updateProject(projectId, { storyBible: plan.bible });
    recordTool(jobId, "story_architect", 9, "sqlite.persist_story_bible", "故事圣经已保存", "写入 SQLite：story_bible");

    for (let index = 0; index < project.episodeCount; index += 1) {
      const episodeNumber = index + 1;
      const progress = 9 + Math.floor((episodeNumber / project.episodeCount) * 12);
      setJobProgress(jobId, { status: "running", stage: "story_architect", progress, message: `正在构思第 ${episodeNumber}/${project.episodeCount} 集` });
      const previous = plan.episodes.map(({ number, title, hook, outline, foreshadowing, cliffhanger }) => ({ number, title, hook, outline, foreshadowing, cliffhanger }));
      const isFinalEpisode = episodeNumber === project.episodeCount;
      const endingContract = isFinalEpisode
        ? "这是终集（单集项目也按终集处理）：必须让主角完成最终选择并解决故事核心问题，回收主要承诺；cliffhanger 字段写有情绪余韵或次要开放可能的结尾落点，不制造未解决的核心主线。foreshadowing 写本集如何回收前文线索；若无前文线索，说明不新增需要续集才能理解的主线伏笔。"
        : "这是连载中的一集：必须完成当集目标并让局面发生变化，同时从人物选择/行动结果自然产生下一集压力。foreshadowing 写本集埋下的具体线索、它提出的问题及预计回收方向；cliffhanger 写结尾当下发生的未解决压力，不能与伏笔重复。";
      const episodeRaw = await executeSkill<Partial<StoryPlan>>(jobId, "story_architect", progress, "story-architecture",
        `只创作第 ${episodeNumber} 集，不输出其他集、人物或故事圣经。严格输出 {\"episodes\":[{\"title\":\"...\",\"hook\":\"...\",\"outline\":\"...\",\"foreshadowing\":\"...\",\"cliffhanger\":\"...\"}]}，数组恰好 1 项，所有值为具体字符串。title 简洁且可区分；hook 写开场第一时间可见/可听的具体事件；outline 依次写进入局面、目标与阻力、主角策略、反制/代价、可见转折、结果，并说明局面改变的事实。${endingContract} 必须承接故事圣经、全部前情和创作者合同，不重复旧事件、不临时改规则。此集目标总时长 ${project.targetDuration} 秒；事件密度与时长匹配。不要输出空泛宣传语或占位文本。`,
        { direction: project.direction, genre: project.genre, tone: project.tone, episodeNumber, episodeCount: project.episodeCount, storyBible: plan.bible, previousEpisodes: previous, targetDuration: project.targetDuration },
        model, activeSkills.get("story-architecture"));
      if (!Array.isArray(episodeRaw.episodes) || episodeRaw.episodes.length !== 1) throw new Error(`第 ${episodeNumber} 集大纲返回数量不正确，要求恰好一集。`);
      const normalizedEpisode = normalizeStoryPlan({ bible: plan.bible, episodes: episodeRaw.episodes, characters: [] }, projectForAgents, {
        requireCharacters: false, requireCharacterVisuals: false, episodeCount: 1, episodeNumberOffset: index,
      }).episodes[0];
      plan.episodes.push(normalizedEpisode);
      replaceEpisodes(projectId, plan.episodes);
      setJobProgress(jobId, { status: "running", stage: "story_architect", progress, message: `已保存第 ${episodeNumber}/${project.episodeCount} 集大纲`, agentName: activeSkills.get("story-architecture")?.agent, skillId: activeSkills.get("story-architecture")?.id, toolName: "sqlite.persist_episode_outline" });
    }
    recordTool(jobId, "story_architect", 21, "sqlite.persist_episode_outlines", "全部分集大纲已保存", `逐集写入 SQLite：${plan.episodes.length} 集`);

    setJobProgress(jobId, { status: "running", stage: "character_designer", progress: 23, message: "根据故事设计主要角色" });
    const characterRaw = await executeSkill<{ characters?: unknown }>(jobId, "character_designer", 25, "character-design",
      "根据已给故事圣经和全部分集大纲设计 1–5 位有实际剧情作用的主要角色。严格输出 {\"characters\":[{\"name\":\"...\",\"role\":\"...\",\"age\":\"...\",\"description\":\"...\",\"personality\":\"...\",\"motivation\":\"...\",\"visualDescription\":\"...\",\"turnaroundPrompt\":\"...\",\"voice\":\"...\",\"palette\":\"...\",\"costume\":\"...\",\"negativePrompt\":\"...\"}]}。description 写人物身份与戏剧功能；personality 用行为倾向而非形容词堆叠；motivation 写当前可行动的目标和阻力；visualDescription 写跨场景稳定身份锚点与识别原因；costume 写故事初始造型并说明之后的剧情变体按何条件出现；turnaroundPrompt 用项目画风描述同一造型的正、侧、背视图；voice 写可表演的声音特征；palette 给出主辅色及使用理由；negativePrompt 只排除与正向设定冲突的漂移。每个字段不得缺失，不要输出多余人物、镜头或剧本，不假设参考图已提供。",
      { storyBible: plan.bible, episodes: plan.episodes.map(({ number, title, hook, outline, cliffhanger }) => ({ number, title, hook, outline, cliffhanger })), visualStyle: project.visualStyle, genre: project.genre },
      model, activeSkills.get("character-design"));
    const designedPlan = normalizeStoryPlan({ bible: plan.bible, episodes: plan.episodes, characters: characterRaw.characters as StoryPlan["characters"] }, projectForAgents);
    plan.characters = designedPlan.characters;
    replaceCharacters(projectId, plan.characters);
    recordTool(jobId, "character_designer", 28, "sqlite.persist_character_bible", "角色设定与外观合同已保存", `写入 SQLite：${plan.characters.length} 位角色`);

    setJobProgress(jobId, { status: "running", stage: "screenwriter", progress: 30, message: "开始逐集编剧" });
    let completedScripts = 0;
    const episodeScriptsCheckpoint = new Map<number, string>();
    const episodeScripts = await mapWithConcurrency(plan.episodes, 1, async (episode) => {
      const raw = await executeSkill<unknown>(jobId, "screenwriter", 32, "screenwriting",
        `只写第 ${episode.number} 集。严格输出 {\"script\":\"完整剧本正文\"}。正文使用简体中文，按“场次标题（内/外景·地点·时间）—可见动作—角色名—对白/反应”组织。开场尽快兑现本集 hook；每场围绕一个戏剧任务，写清目标受阻、策略、对手反应、代价和离场状态变化；对白有角色差异和当下目的，不做观众已知的信息复述。遵循故事圣经、人物外观/动机、道具事实和本集大纲；不可临时增加世界规则、角色关系或新剧情线。按 ${project.targetDuration} 秒目标安排实际可表演的动作与对白，为停顿/反应留时间；极短片长就删减事件而非压缩成无法说完的台词。结尾完成大纲规定的当集结果；只有非终集保留后续悬念，终集解决核心矛盾。只返回一个 JSON，不输出解析、摘要或镜头指令。`, {
          direction: project.direction, storyBible: plan.bible, characters: plan.characters, episode, targetDuration: project.targetDuration,
        }, model, activeSkills.get("screenwriting"));
      const script = normalizeScript(raw);
      completedScripts += 1;
      episodeScriptsCheckpoint.set(episode.number, script);
      replaceEpisodes(projectId, plan.episodes.map((item) => ({ ...item, script: episodeScriptsCheckpoint.get(item.number) ?? "" })));
      const progress = 30 + Math.round((completedScripts / plan.episodes.length) * 20);
      const activeScreenwriter = activeSkills.get("screenwriting")!;
      setJobProgress(jobId, { status: "running", stage: "screenwriter", progress, message: `已完成 ${completedScripts}/${plan.episodes.length} 集剧本`, agentName: activeScreenwriter.agent, skillId: activeScreenwriter.id, toolName: "llm.chat.completions" });
      return { ...episode, script };
    });
    replaceEpisodes(projectId, episodeScripts);
    recordTool(jobId, "screenwriter", 52, "sqlite.persist_episode_scripts", "分集剧本已保存", `写入 SQLite：${episodeScripts.length} 集剧本`);

    setJobProgress(jobId, { status: "running", stage: "storyboard_director", progress: 65, message: "开始按集拆解可执行分镜" });
    const shotsCheckpoint = new Map<number, PlannedShot[]>();
    const shotsByEpisode = await mapWithConcurrency(episodeScripts, 1, async (episode, index) => {
      const raw = await executeSkill<unknown>(jobId, "storyboard_director", 68 + Math.floor(index / episodeScripts.length * 8), "storyboard",
        `将本集完整剧本转换为镜头表。镜头数由戏剧信息、动作、反应与节奏决定，不按固定公式凑数。严格输出 {\"shots\":[{\"sceneTitle\":\"...\",\"description\":\"...\",\"action\":\"...\",\"composition\":\"...\",\"camera\":\"...\",\"dialogue\":\"...\",\"sound\":\"...\",\"imagePrompt\":\"...\",\"videoPrompt\":\"...\",\"duration\":5}]}。每镜 description 标出剧本场次/动作依据；action 只写一个主动作及结果；composition 说明主体、前后景、视线/画面位置；camera 写景别、机位和必要运镜；dialogue 必须是剧本原句并注明说话者，无对白填空字符串；sound 写必要的环境声/音效，无特殊声音填空字符串。duration 为 2–15 秒，台词和动作能在时长内完成，所有镜头合计接近 ${project.targetDuration} 秒。imagePrompt 只写一个静态关键帧；videoPrompt 写视觉锚点、起始状态、一个动作、反应/结果、摄影机运动、结束状态。重复角色必要身份锚点；只引用实际提供/已生成的参考素材。画幅 ${project.aspectRatio}。严格依据剧本，不添加角色、台词、物件或剧情。`, {
          storyBible: plan.bible, characters: designedPlan.characters, episode, targetDuration: project.targetDuration,
        }, model, activeSkills.get("storyboard"));
      const shots = normalizeShots(raw, index + 1, 90);
      shotsCheckpoint.set(episode.number, shots);
      replaceShots(projectId, [...shotsCheckpoint.values()].flat());
      const activeStoryboard = activeSkills.get("storyboard")!;
      setJobProgress(jobId, { status: "running", stage: "storyboard_director", progress: 68 + Math.round(((index + 1) / episodeScripts.length) * 14), message: `已完成第 ${index + 1}/${episodeScripts.length} 集分镜`, agentName: activeStoryboard.agent, skillId: activeStoryboard.id, toolName: "llm.chat.completions" });
      return shots;
    });
    const allShots = shotsByEpisode.flat() as PlannedShot[];
    replaceShots(projectId, allShots);
    recordTool(jobId, "storyboard_director", 84, "sqlite.persist_storyboard", "镜头分镜已保存", `写入 SQLite：${allShots.length} 个镜头`);

    setJobProgress(jobId, { status: "running", stage: "continuity_editor", progress: 88, message: "开始连续性与可拍性审稿" });
    const reviewRaw = await executeSkill<Partial<ReviewReport>>(jobId, "continuity_editor", 90, "continuity-review",
      "做证据化制作前审查，不替用户打艺术偏好分。逐项核对用户约束、故事因果/终局兑现、规则代价、人物动机与事实、剧本可演性与时长、每镜剧本依据、动作交接、外观连续性、静帧/视频提示词可执行性。每个问题都引用集数和字段/镜头，说明会造成什么制作或理解后果，并给最小可执行修改；没有证据的问题不写。score 只衡量本次输入材料的内部一致性和制作准备度，summary 明确检查范围与材料缺口，不代表市场价值或生成成功率。输出 {\"score\":0,\"summary\":\"...\",\"issues\":[{\"severity\":\"high|medium|low\",\"category\":\"...\",\"issue\":\"...\",\"evidence\":\"...\",\"suggestion\":\"...\"}],\"strengths\":[\"...\"]}。只审查输入材料，不声称修复或检查未提供的图/视频。", {
        bible: plan.bible, characters: designedPlan.characters, episodes: episodeScripts, shots: allShots,
      }, model, activeSkills.get("continuity-review"));
    const review = normalizeReview(reviewRaw);
    updateProject(projectId, { status: "ready", review });
    recordTool(jobId, "continuity_editor", 98, "sqlite.persist_continuity_report", "审稿报告已保存", "写入 SQLite：review_json");
    setJobProgress(jobId, { status: "completed", stage: "completed", progress: 100, message: "真实模型创作完成；剧本、人物设定、分镜与审稿均已保存" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "创作流程失败";
    recordErrorLog({ module: "AI 创作", action: "creative-pipeline", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, { status: "failed", stage: "failed", progress: 100, message, error: message });
    throw error;
  }
}

export function enqueueCreativePipeline(projectId: string): string {
  const job = createJob(projectId, "creative");
  setJobProgress(job.id, { status: "queued", stage: "queued", progress: 0, message: "任务已进入创作队列" });
  void runCreativePipeline(projectId, job.id).catch(() => undefined);
  return job.id;
}

export async function runRenderJob(projectId: string, jobId: string, renderer: (onProgress: (message: string, toolName?: string, provider?: string) => void) => Promise<void>, providerName = "视频引擎"): Promise<void> {
  try {
    const isComfyUI = providerName === "ComfyUI";
    setJobProgress(jobId, { status: "running", stage: "rendering", progress: 2, message: `已提交 ${providerName} 视频生成任务`, toolName: isComfyUI ? "comfyui.prompt" : "video_model.submit", provider: providerName });
    await renderer((message, toolName = isComfyUI ? "comfyui.history" : "video_model.status", provider = providerName) => setJobProgress(jobId, { status: "running", stage: "rendering", progress: 50, message, toolName, provider }));
    updateProject(projectId, { status: "ready" });
    setJobProgress(jobId, { status: "completed", stage: "completed", progress: 100, message: "视频生成任务完成，已生成的片段保存在本地", toolName: isComfyUI ? "comfyui.view" : "video_model.download", provider: providerName });
  } catch (error) {
    const message = error instanceof Error ? error.message : "渲染失败";
    recordErrorLog({ module: "视频生成", action: "render-job", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, { status: "failed", stage: "failed", progress: 100, message, error: message });
  }
}

export { sleep };
