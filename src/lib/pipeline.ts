import "server-only";

import { createHash } from "node:crypto";
import {
  getJob,
  getOrCreateActiveJob,
  getProject,
  replaceCharacters,
  replaceEpisodes,
  saveStoryboardBatch,
  updateEpisodeScript,
  setJobProgress,
  updateProject,
} from "./database";
import {
  callAgent,
  isScriptDurationValid,
  isTextProviderConfigured,
  normalizeReview,
  normalizeScript,
  normalizeShots,
  normalizeStoryPlan,
  type PlannedShot,
  type StoryPlan,
} from "./agents";
import { getModelProfile } from "./model-settings";
import { creativeSkills, getCreativeSkill } from "./skills";
import { recordErrorLog } from "./error-logs";
import type { JobRecord, ProjectRecord, ReviewReport } from "./types";
import {
  MAX_EPISODE_DURATION_SECONDS,
  MIN_SHOT_DURATION_SECONDS,
  maxShotsForEpisode,
} from "./production-limits";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const STORYBOARD_BATCH_MAX_CHARS = 100;
// Keep this below the relay's 120s read window while allowing slower script responses.
const SCRIPTWRITER_STREAM_TIMEOUT_MS = 115_000;
const STORYBOARD_STREAM_TIMEOUT_MS = 75_000;
// The relay can remain quiet during reasoning. Wait close to its known 120s proxy cap.
const REVIEW_STREAM_TIMEOUT_MS = 118_000;
const REVIEW_MAX_OUTPUT_TOKENS = 2_400;
const storyboardScriptHash = (script: string) =>
  createHash("sha256").update(script).digest("hex").slice(0, 16);

type StoryboardBatch = { script: string; contextBefore: string; contextAfter: string };

function splitStoryboardScript(script: string): StoryboardBatch[] {
  const normalized = script.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const pieces = normalized
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .flatMap((paragraph) => {
      const segments: string[] = [];
      let remaining = paragraph;
      while (remaining.length > STORYBOARD_BATCH_MAX_CHARS) {
        const window = remaining.slice(0, STORYBOARD_BATCH_MAX_CHARS);
        const punctuation = Math.max(
          window.lastIndexOf("。"),
          window.lastIndexOf("！"),
          window.lastIndexOf("？"),
          window.lastIndexOf("；"),
          window.lastIndexOf("!"),
          window.lastIndexOf("?"),
          window.lastIndexOf(";"),
        );
        const breakAt =
          punctuation >= STORYBOARD_BATCH_MAX_CHARS * 0.55
            ? punctuation + 1
            : STORYBOARD_BATCH_MAX_CHARS;
        segments.push(remaining.slice(0, breakAt).trim());
        remaining = remaining.slice(breakAt).trim();
      }
      if (remaining) segments.push(remaining);
      return segments;
    });

  const chunks: string[] = [];
  let current: string[] = [];
  let currentLength = 0;
  for (const piece of pieces) {
    if (current.length && currentLength + piece.length + 2 > STORYBOARD_BATCH_MAX_CHARS) {
      chunks.push(current.join("\n\n"));
      current = [];
      currentLength = 0;
    }
    current.push(piece);
    currentLength += piece.length + (current.length > 1 ? 2 : 0);
  }
  if (current.length) chunks.push(current.join("\n\n"));

  return chunks.map((batch, index) => ({
    script: batch,
    contextBefore: index > 0 ? chunks[index - 1].slice(-72) : "",
    contextAfter: index < chunks.length - 1 ? chunks[index + 1].slice(0, 72) : "",
  }));
}

function storyboardContext(
  project: Pick<ProjectRecord, "storyBible" | "creativeBrief">,
  characters: Array<{
    name: string;
    role: string;
    age: string;
    visualDescription: string;
    costume: string;
    palette: string;
  }>,
  scriptSegment: string,
) {
  const mentioned = characters.filter((character) => scriptSegment.includes(character.name));
  const selected = mentioned.length ? mentioned : characters.slice(0, 4);
  return {
    creativeBrief: project.creativeBrief,
    storyBible: project.storyBible
      ? {
          logline: project.storyBible.logline,
          world: project.storyBible.world.slice(0, 500),
          visualContract: project.storyBible.visualContract.slice(0, 500),
        }
      : null,
    characters: selected.map(({ name, role, age, visualDescription, costume, palette }) => ({
      name,
      role,
      age,
      visualDescription: visualDescription.slice(0, 240),
      costume: costume.slice(0, 160),
      palette: palette.slice(0, 100),
    })),
  };
}

const storyboardPrompt = (
  episodeNumber: number,
  batchIndex: number,
  total: number,
  aspectRatio: string,
  targetDuration: number,
) =>
  `只把给定剧本片段转为分镜，严禁扩写。最多 2 镜，通常 1 镜；覆盖本段关键行动，不逐句切台词。输出 JSON：{"shots":[{"sceneTitle":"","description":"","action":"","composition":"","camera":"","dialogue":"","sound":"","imagePrompt":"","videoPrompt":"","duration":5}]}。所有字段用短句；对白逐字引用并写说话者，无对白填空。imagePrompt 写单帧画面，videoPrompt 写一个动作和结果。不得添加剧情、人物或物件；保持动作、持物连续。时长 2–15 秒，合计约 ${targetDuration} 秒；画幅 ${aspectRatio}。第 ${episodeNumber} 集，片段 ${batchIndex + 1}/${total}。`;

function splitStoryboardRetryText(text: string): [string, string] | null {
  const normalized = text.trim();
  if (normalized.length < 45) return null;
  const midpoint = Math.floor(normalized.length / 2);
  const min = Math.floor(normalized.length * 0.32);
  const max = Math.ceil(normalized.length * 0.68);
  const boundaries = [...normalized.matchAll(/[。！？；，,\n]/g)]
    .map((match) => (match.index ?? -1) + 1)
    .filter((index) => index >= min && index <= max);
  const splitAt =
    boundaries.sort((a, b) => Math.abs(a - midpoint) - Math.abs(b - midpoint))[0] ?? midpoint;
  const first = normalized.slice(0, splitAt).trim();
  const second = normalized.slice(splitAt).trim();
  return first && second ? [first, second] : null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const output = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        output[index] = await worker(items[index], index);
      }
    }),
  );
  return output;
}

async function executeSkill<T>(
  jobId: string,
  stage: string,
  progress: number,
  skillId: Parameters<typeof getCreativeSkill>[0],
  instruction: string,
  input: unknown,
  model: NonNullable<ReturnType<typeof getModelProfile>>,
  selectedSkill?: ReturnType<typeof getCreativeSkill>,
  requestOptions: { streamTimeoutMs?: number; maxOutputTokens?: number } = {},
): Promise<T> {
  const skill = selectedSkill ?? getCreativeSkill(skillId);
  if (!model.apiKey || !model.model)
    throw new Error("没有启用的文本模型；请先配置并启用服务后再运行。");
  const trace = {
    status: "running" as const,
    stage,
    progress,
    agentName: skill.agent,
    skillId: skill.id,
    toolName: "llm.chat.completions",
    provider: `${model.name} · ${model.model}`,
  };
  setJobProgress(jobId, {
    ...trace,
    message: `调用模型：${skill.name}`,
    detail: "已加载本地 Skill 指令；输入内容按当前项目生成。",
  });
  let lastStreamProgressAt = 0;
  let lastStreamActivityAt = 0;
  let receivedChars = 0;
  const activityIsRecent = () => Date.now() - lastStreamActivityAt < 45_000;
  const progressTimer = setInterval(
    () =>
      setJobProgress(jobId, {
        ...trace,
        message:
          receivedChars || activityIsRecent()
            ? `模型正在处理：${skill.name}`
            : `等待模型首个响应片段：${skill.name}`,
        detail: receivedChars
          ? `已收到约 ${receivedChars.toLocaleString("zh-CN")} 个文本字符，SSE 仍在传输。`
          : activityIsRecent()
            ? "模型流仍有活动，可能正在进行推理；正文尚未开始输出。"
            : "请求已提交，正在等待模型流的首个响应事件。",
      }),
    15_000,
  );
  let result: T;
  try {
    result = await callAgent<T>(
      skill.agent,
      `${skill.instructions}\n\n本阶段额外要求：${instruction}`,
      input,
      model,
      {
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
        onActivity: () => {
          lastStreamActivityAt = Date.now();
        },
        onReconnect: ({ attempt, maxAttempts, reason }) =>
          setJobProgress(jobId, {
            ...trace,
            message: `模型连接中断，正在自动重连（${attempt}/${maxAttempts}）`,
            detail: `${reason}；当前请求会重新提交，未完整的流式输出已清空。`,
          }),
        streamTimeoutMs: requestOptions.streamTimeoutMs,
        maxOutputTokens: requestOptions.maxOutputTokens,
      },
    );
  } finally {
    clearInterval(progressTimer);
  }
  setJobProgress(jobId, {
    ...trace,
    message: `模型返回：${skill.name}`,
    detail: "收到模型输出并进入结构校验。",
  });
  return result;
}

type StoryboardContext = {
  episodeNumber: number;
  episodeTitle: string;
  project: Pick<ProjectRecord, "storyBible" | "aspectRatio" | "creativeBrief">;
  characters: Array<{
    name: string;
    role: string;
    age: string;
    visualDescription: string;
    costume: string;
    palette: string;
  }>;
  batch: StoryboardBatch;
  batchIndex: number;
  totalBatches: number;
  targetDuration: number;
  precedingShots: Array<
    Pick<
      PlannedShot,
      "sceneTitle" | "description" | "action" | "composition" | "camera" | "dialogue" | "duration"
    >
  >;
  jobId: string;
  progress: number;
  model: NonNullable<ReturnType<typeof getModelProfile>>;
  skill: ReturnType<typeof getCreativeSkill>;
};

async function generateStoryboardBatch(
  context: StoryboardContext,
  depth = 0,
): Promise<PlannedShot[]> {
  const {
    episodeNumber,
    episodeTitle,
    project,
    characters,
    batch,
    batchIndex,
    totalBatches,
    targetDuration,
    precedingShots,
    jobId,
    progress,
    model,
    skill,
  } = context;
  const prompt = storyboardPrompt(
    episodeNumber,
    batchIndex,
    totalBatches,
    project.aspectRatio,
    targetDuration,
  );
  try {
    const raw = await executeSkill<unknown>(
      jobId,
      "storyboard_director",
      progress,
      "storyboard",
      prompt,
      {
        ...storyboardContext(project, characters, batch.script),
        episode: { number: episodeNumber, title: episodeTitle },
        scriptSegment: batch.script,
        contextBefore: batch.contextBefore.slice(-72),
        contextAfter: batch.contextAfter.slice(0, 72),
        precedingShots: precedingShots.slice(-2).map((shot) => ({
          sceneTitle: shot.sceneTitle.slice(0, 60),
          description: shot.description.slice(0, 100),
          action: shot.action.slice(0, 80),
          composition: shot.composition.slice(0, 80),
          camera: shot.camera.slice(0, 50),
          dialogue: shot.dialogue.slice(0, 100),
          duration: shot.duration,
        })),
        targetDuration,
      },
      model,
      skill,
      { streamTimeoutMs: STORYBOARD_STREAM_TIMEOUT_MS, maxOutputTokens: 1_500 },
    );
    const shotCount = (raw as { shots?: unknown } | null)?.shots;
    if (Array.isArray(shotCount) && shotCount.length > 2)
      throw new Error(`第 ${episodeNumber} 集该片段分镜超过 2 镜上限，请缩短当前片段后再生成。`);
    return normalizeShots(raw, episodeNumber, 2);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const parts =
      depth < 2 && /秒内没有收到(?:首个|后续)/.test(message)
        ? splitStoryboardRetryText(batch.script)
        : null;
    if (!parts) throw error;
    setJobProgress(jobId, {
      status: "running",
      stage: "storyboard_director",
      progress,
      message: `第 ${episodeNumber} 集分镜响应慢，已自动缩小片段重试（第 ${depth + 1} 次）`,
      agentName: skill.agent,
      skillId: skill.id,
      toolName: "llm.chat.completions",
      detail: `原片段约 ${batch.script.length} 字；拆分后分别生成并合并，降低单次等待。`,
    });
    const [firstText, secondText] = parts;
    const firstTarget = Math.max(
      2,
      Math.round((targetDuration * firstText.length) / batch.script.length),
    );
    const firstShots = await generateStoryboardBatch(
      {
        ...context,
        batch: {
          script: firstText,
          contextBefore: batch.contextBefore,
          contextAfter: secondText.slice(0, 72),
        },
        targetDuration: firstTarget,
        precedingShots,
      },
      depth + 1,
    );
    const secondShots = await generateStoryboardBatch(
      {
        ...context,
        batch: {
          script: secondText,
          contextBefore: firstText.slice(-72),
          contextAfter: batch.contextAfter,
        },
        targetDuration: Math.max(2, targetDuration - firstTarget),
        precedingShots: [...precedingShots, ...firstShots],
      },
      depth + 1,
    );
    return [...firstShots, ...secondShots];
  }
}

const continuityReviewInstruction =
  '做证据化制作前审查，不替用户打艺术偏好分。逐项核对用户约束、故事因果/终局兑现、规则代价、人物动机与事实、剧本可演性与时长、每镜剧本依据、动作交接、外观连续性、静帧/视频提示词可执行性。每个问题引用集数和字段/镜头，说明制作或理解后果，并给最小可执行修改；无证据的问题不写。score 只衡量材料内部一致性与制作准备度，不代表市场价值或生成成功率；summary 说明检查范围与材料缺口。最多列 12 个最重要的问题，summary 不超过 120 字。输出 {"score":0,"summary":"...","issues":[{"severity":"high|medium|low","category":"...","issue":"...","evidence":"...","suggestion":"..."}],"strengths":["..."]}。只审查输入材料，不声称修复或检查未提供的图/视频。';

async function runContinuityReview(
  jobId: string,
  input: {
    bible: NonNullable<ProjectRecord["storyBible"]>;
    creativeBrief?: ProjectRecord["creativeBrief"];
    characters: unknown[];
    episodes: unknown[];
    shots: unknown[];
  },
  model: NonNullable<ReturnType<typeof getModelProfile>>,
  skill: ReturnType<typeof getCreativeSkill>,
): Promise<ReviewReport> {
  const raw = await executeSkill<Partial<ReviewReport>>(
    jobId,
    "continuity_editor",
    90,
    "continuity-review",
    continuityReviewInstruction,
    input,
    model,
    skill,
    {
      streamTimeoutMs: REVIEW_STREAM_TIMEOUT_MS,
      maxOutputTokens: REVIEW_MAX_OUTPUT_TOKENS,
    },
  );
  return normalizeReview(raw);
}

function recordTool(
  jobId: string,
  stage: string,
  progress: number,
  toolName: string,
  message: string,
  detail: string,
) {
  setJobProgress(jobId, {
    status: "running",
    stage,
    progress,
    message,
    agentName: "OrangeComedy 工作流",
    toolName,
    provider: "SQLite 本地项目库",
    detail,
  });
}

export async function runCreativePipeline(projectId: string, jobId: string): Promise<void> {
  const loadProject = () => {
    const value = getProject(projectId);
    if (!value) throw new Error("项目不存在");
    return value;
  };
  let project = loadProject();
  try {
    if (project.targetDuration > MAX_EPISODE_DURATION_SECONDS) {
      updateProject(projectId, { targetDuration: MAX_EPISODE_DURATION_SECONDS });
      project = getProject(projectId)!;
    }
    const model = getModelProfile("text");
    if (!isTextProviderConfigured() || !model?.apiKey || !model.model)
      throw new Error("尚未启用文本模型；请先在「模型与工具」中配置并测试连接。");
    const activeSkills = new Map(
      creativeSkills.map((skill) => [skill.id, getCreativeSkill(skill.id)]),
    );
    const projectForAgents = { ...project, generationMode: "ai" } as ProjectRecord;
    updateProject(projectId, { status: "generating", generationMode: "ai", review: null });

    setJobProgress(jobId, {
      status: "running",
      stage: "story_architect",
      progress: 5,
      message: "先建立故事圣经",
    });
    const foundationRaw = await executeSkill<Partial<StoryPlan>>(
      jobId,
      "story_architect",
      7,
      "story-architecture",
      '本阶段只交付故事圣经，不写分集、角色卡、剧本或镜头。严格输出 {"bible":{"logline":"...","world":"...","seasonArc":"...","visualContract":"...","audience":"..."}}。logline 写主角、行动目标、主要阻力、失败代价和独特看点；world 写故事时空与可检验规则、限制和代价；seasonArc 写开局、主要升级、中段变化、终局选择和结果，必须能承接用户要求的集数与单集时长；visualContract 写角色识别、场景基调、色彩/光线和构图方向，避免用任何一部作品的专属画风替代原创设计；audience 描述观众期待的情绪体验。用输入中的用户事实，不把推测说成已确认。每项都写具体且可供后续模型使用。',
      {
        direction: project.direction,
        genre: project.genre,
        tone: project.tone,
        visualStyle: project.visualStyle,
        episodeCount: project.episodeCount,
        targetDuration: project.targetDuration,
        aspectRatio: project.aspectRatio,
        creativeBrief: project.creativeBrief,
      },
      model,
      activeSkills.get("story-architecture"),
    );
    const foundation = normalizeStoryPlan(foundationRaw, projectForAgents, {
      requireEpisodeOutlines: false,
      requireCharacters: false,
    });
    const plan: StoryPlan = { ...foundation, episodes: [], characters: [] };
    updateProject(projectId, { storyBible: plan.bible });
    recordTool(
      jobId,
      "story_architect",
      9,
      "sqlite.persist_story_bible",
      "故事圣经已保存",
      "写入 SQLite：story_bible",
    );

    for (let index = 0; index < project.episodeCount; index += 1) {
      const episodeNumber = index + 1;
      const progress = 9 + Math.floor((episodeNumber / project.episodeCount) * 12);
      setJobProgress(jobId, {
        status: "running",
        stage: "story_architect",
        progress,
        message: `正在构思第 ${episodeNumber}/${project.episodeCount} 集`,
      });
      const previous = plan.episodes.map(
        ({ number, title, hook, outline, foreshadowing, cliffhanger }) => ({
          number,
          title,
          hook,
          outline,
          foreshadowing,
          cliffhanger,
        }),
      );
      const isFinalEpisode = episodeNumber === project.episodeCount;
      const endingContract = isFinalEpisode
        ? "这是终集（单集项目也按终集处理）：必须让主角完成最终选择并解决故事核心问题，回收主要承诺；cliffhanger 字段写有情绪余韵或次要开放可能的结尾落点，不制造未解决的核心主线。foreshadowing 写本集如何回收前文线索；若无前文线索，说明不新增需要续集才能理解的主线伏笔。"
        : "这是连载中的一集：必须完成当集目标并让局面发生变化，同时从人物选择/行动结果自然产生下一集压力。foreshadowing 写本集埋下的具体线索、它提出的问题及预计回收方向；cliffhanger 写结尾当下发生的未解决压力，不能与伏笔重复。";
      const episodeRaw = await executeSkill<Partial<StoryPlan>>(
        jobId,
        "story_architect",
        progress,
        "story-architecture",
        `只创作第 ${episodeNumber} 集，不输出其他集、人物或故事圣经。严格输出 {\"episodes\":[{\"title\":\"...\",\"hook\":\"...\",\"outline\":\"...\",\"foreshadowing\":\"...\",\"cliffhanger\":\"...\"}]}，数组恰好 1 项，所有值为具体字符串。title 简洁且可区分；hook 写开场第一时间可见/可听的具体事件；outline 依次写进入局面、目标与阻力、主角策略、反制/代价、可见转折、结果，并说明局面改变的事实。${endingContract} 必须承接故事圣经、全部前情和创作者合同，不重复旧事件、不临时改规则。此集目标总时长 ${project.targetDuration} 秒；事件密度与时长匹配。不要输出空泛宣传语或占位文本。`,
        {
          direction: project.direction,
          genre: project.genre,
          tone: project.tone,
          creativeBrief: project.creativeBrief,
          episodeNumber,
          episodeCount: project.episodeCount,
          storyBible: plan.bible,
          previousEpisodes: previous,
          targetDuration: project.targetDuration,
        },
        model,
        activeSkills.get("story-architecture"),
      );
      if (!Array.isArray(episodeRaw.episodes) || episodeRaw.episodes.length !== 1)
        throw new Error(`第 ${episodeNumber} 集大纲返回数量不正确，要求恰好一集。`);
      const normalizedEpisode = normalizeStoryPlan(
        { bible: plan.bible, episodes: episodeRaw.episodes, characters: [] },
        projectForAgents,
        {
          requireCharacters: false,
          requireCharacterVisuals: false,
          episodeCount: 1,
          episodeNumberOffset: index,
        },
      ).episodes[0];
      plan.episodes.push(normalizedEpisode);
      replaceEpisodes(projectId, plan.episodes);
      setJobProgress(jobId, {
        status: "running",
        stage: "story_architect",
        progress,
        message: `已保存第 ${episodeNumber}/${project.episodeCount} 集大纲`,
        agentName: activeSkills.get("story-architecture")?.agent,
        skillId: activeSkills.get("story-architecture")?.id,
        toolName: "sqlite.persist_episode_outline",
      });
    }
    recordTool(
      jobId,
      "story_architect",
      21,
      "sqlite.persist_episode_outlines",
      "全部分集大纲已保存",
      `逐集写入 SQLite：${plan.episodes.length} 集`,
    );

    setJobProgress(jobId, {
      status: "running",
      stage: "character_designer",
      progress: 23,
      message: "根据故事设计主要角色",
    });
    const characterRaw = await executeSkill<{ characters?: unknown }>(
      jobId,
      "character_designer",
      25,
      "character-design",
      '根据已给故事圣经和全部分集大纲设计 1–5 位有实际剧情作用的主要角色。严格输出 {"characters":[{"name":"...","role":"...","age":"...","description":"...","personality":"...","motivation":"...","visualDescription":"...","turnaroundPrompt":"...","voice":"...","palette":"...","costume":"...","negativePrompt":"..."}]}。description 写人物身份与戏剧功能；personality 用行为倾向而非形容词堆叠；motivation 写当前可行动的目标和阻力；visualDescription 写跨场景稳定身份锚点与识别原因；costume 写故事初始造型并说明之后的剧情变体按何条件出现；turnaroundPrompt 用项目画风描述同一造型的正、侧、背视图；voice 写可表演的声音特征；palette 给出主辅色及使用理由；negativePrompt 只排除与正向设定冲突的漂移。每个字段不得缺失，不要输出多余人物、镜头或剧本，不假设参考图已提供。',
      {
        creativeBrief: project.creativeBrief,
        storyBible: plan.bible,
        episodes: plan.episodes.map(({ number, title, hook, outline, cliffhanger }) => ({
          number,
          title,
          hook,
          outline,
          cliffhanger,
        })),
        visualStyle: project.visualStyle,
        genre: project.genre,
      },
      model,
      activeSkills.get("character-design"),
    );
    const designedPlan = normalizeStoryPlan(
      {
        bible: plan.bible,
        episodes: plan.episodes,
        characters: characterRaw.characters as StoryPlan["characters"],
      },
      projectForAgents,
    );
    plan.characters = designedPlan.characters;
    replaceCharacters(projectId, plan.characters);
    recordTool(
      jobId,
      "character_designer",
      28,
      "sqlite.persist_character_bible",
      "角色设定与外观合同已保存",
      `写入 SQLite：${plan.characters.length} 位角色`,
    );

    setJobProgress(jobId, {
      status: "running",
      stage: "screenwriter",
      progress: 30,
      message: "开始逐集编剧",
    });
    let completedScripts = 0;
    const episodeScriptsCheckpoint = new Map<number, string>();
    const episodeScripts = await mapWithConcurrency(plan.episodes, 1, async (episode) => {
      const isFinalEpisode = episode.number === project.episodeCount;
      const previousEpisodeEnds = plan.episodes
        .filter((item) => item.number < episode.number)
        .slice(-2)
        .map((item) => ({
          number: item.number,
          title: item.title,
          ending: item.cliffhanger,
          previousScriptEnding: episodeScriptsCheckpoint.get(item.number)?.slice(-1_500) ?? "",
        }));
      const raw = await executeSkill<unknown>(
        jobId,
        "screenwriter",
        32,
        "screenwriting",
        `只写第 ${episode.number}/${project.episodeCount} 集的完整短视频剧本。先把当前集纲落实为“进入状态—主角目标—具体阻力—策略与反制—代价/信息变化—关键选择—退出状态”的因果链，再写成可表演、可剪辑的时间轴，不输出分析表。第一段尽快兑现开场 hook；每个时间段都必须有可见动作、声音或信息变化，推动人物关系、权力、风险或物理状态发生变化。关键转折须有事实依据，不能靠巧合救场、突然转念或临时新增规则、关系和反派。对白符合人物身份、关系及当下目的，不复述刚发生的动作、不解释观众已知信息，人物之间要有真实可听的声音差异。忠实遵循当前集的 hook、outline、foreshadowing、cliffhanger、故事圣经、人物动机及前集已发生事实。${isFinalEpisode ? "这是终集：解决核心矛盾并兑现主线承诺，可以留下情绪余韵或次要开放可能，不得把主线留给不存在的下一集。" : "这是连载集：兑现当集结果，下一集压力必须由本集行动或后果自然产生。"}按 ${project.targetDuration} 秒目标估算可表演的台词、动作、停顿和读字；不足时删减次要事件，不把台词压到无法演出。\n\n【强制时间轴格式】整集时间从 0 秒开始，到 ${project.targetDuration} 秒结束。按剧情动作拆成连续时间段，不能只写文学化场景或概括性段落；每段必须明确说明这几秒发生了什么，不能只用抽象情绪形容。格式示例：\n【0–4秒｜开场钩子】\n画面 / 动作：可被拍到的具体动作、人物位置、道具状态和变化。\n对白 / 旁白：角色名：台词；没有对白写“无”。\n声音 / 字幕：关键音效、环境声或屏幕文字；没有就写“无”。\n\n时间段起止值必须是全集累计秒数，第一段从 0 秒开始；前后段严格首尾相接、不得重叠或留空档，最后一段必须结束在 ${project.targetDuration} 秒。每段建议 2–8 秒，单段不超过 15 秒；全剧至少 3 段。不要把所有动作、对白压进一个时间段；不要为凑时长加无效停顿或重复对白。每段动作要可见、具体、能演，台词应符合人物身份和当下目的。关键物件须写清持有人和状态变化；地点与时间写在对应时间段的画面 / 动作里。只输出简体中文剧本正文所在的合法 JSON，JSON 只有 script 字段；script 中不要输出总结、评分、节拍表、分镜提示词或 Markdown 围栏。`,
        {
          direction: project.direction,
          creativeBrief: project.creativeBrief,
          storyBible: plan.bible,
          characters: plan.characters,
          episode: {
            ...episode,
            productionContract: {
              targetDurationSeconds: project.targetDuration,
              aspectRatio: project.aspectRatio,
              isFinalEpisode,
            },
          },
          previousEpisodeEnds,
          targetDuration: project.targetDuration,
        },
        model,
        activeSkills.get("screenwriting"),
        { streamTimeoutMs: SCRIPTWRITER_STREAM_TIMEOUT_MS },
      );
      const script = normalizeScript(raw, project.targetDuration);
      completedScripts += 1;
      episodeScriptsCheckpoint.set(episode.number, script);
      replaceEpisodes(
        projectId,
        plan.episodes.map((item) => ({
          ...item,
          script: episodeScriptsCheckpoint.get(item.number) ?? "",
        })),
      );
      const progress = 30 + Math.round((completedScripts / plan.episodes.length) * 20);
      const activeScreenwriter = activeSkills.get("screenwriting")!;
      setJobProgress(jobId, {
        status: "running",
        stage: "screenwriter",
        progress,
        message: `已完成 ${completedScripts}/${plan.episodes.length} 集剧本`,
        agentName: activeScreenwriter.agent,
        skillId: activeScreenwriter.id,
        toolName: "llm.chat.completions",
      });
      return { ...episode, script };
    });
    replaceEpisodes(projectId, episodeScripts);
    recordTool(
      jobId,
      "screenwriter",
      52,
      "sqlite.persist_episode_scripts",
      "分集剧本已保存",
      `写入 SQLite：${episodeScripts.length} 集剧本`,
    );

    setJobProgress(jobId, {
      status: "running",
      stage: "storyboard_director",
      progress: 65,
      message: "开始按集拆解可执行分镜",
    });
    const shotsByEpisode = await mapWithConcurrency(episodeScripts, 1, async (episode, index) => {
      const batches = splitStoryboardScript(episode.script);
      if (!batches.length) throw new Error(`第 ${episode.number} 集剧本为空，无法生成分镜。`);
      const episodeShots: PlannedShot[] = [];
      for (const [batchIndex, batch] of batches.entries()) {
        const maxEpisodeShots = maxShotsForEpisode(project.targetDuration);
        if (episodeShots.length >= maxEpisodeShots)
          throw new Error(
            `第 ${episode.number} 集已达到 ${project.targetDuration} 秒规格下的分镜数量上限（每镜至少 ${MIN_SHOT_DURATION_SECONDS} 秒，最多 ${maxEpisodeShots} 镜）。`,
          );
        const batchTargetDuration = Math.max(
          2,
          Math.round((project.targetDuration * batch.script.length) / episode.script.length),
        );
        const progress =
          65 + Math.floor(((index + batchIndex / batches.length) / episodeScripts.length) * 19);
        setJobProgress(jobId, {
          status: "running",
          stage: "storyboard_director",
          progress,
          message: `正在生成第 ${episode.number} 集分镜（片段 ${batchIndex + 1}/${batches.length}）`,
          agentName: activeSkills.get("storyboard")?.agent,
          skillId: activeSkills.get("storyboard")?.id,
          toolName: "llm.chat.completions",
          provider: `${model.name} · ${model.model}`,
          detail: `本次仅处理约 ${batch.script.length} 字剧本，降低单次模型响应规模；已完成 ${episodeShots.length} 镜。`,
        });
        const normalized = await generateStoryboardBatch({
          episodeNumber: episode.number,
          episodeTitle: episode.title,
          project,
          characters: designedPlan.characters,
          batch,
          batchIndex,
          totalBatches: batches.length,
          targetDuration: batchTargetDuration,
          precedingShots: episodeShots.slice(-4),
          jobId,
          progress,
          model,
          skill: activeSkills.get("storyboard")!,
        });
        const shotDurationTotal = [...episodeShots, ...normalized].reduce(
          (sum, shot) => sum + shot.duration,
          0,
        );
        if (
          episodeShots.length + normalized.length > maxEpisodeShots ||
          shotDurationTotal > project.targetDuration
        ) {
          throw new Error(
            `第 ${episode.number} 集分镜累计 ${shotDurationTotal} 秒，超过单集 ${project.targetDuration} 秒上限；本批未保存，已保存分镜仍保留。`,
          );
        }
        const nextNumber = episodeShots.length + 1;
        const newShots = normalized.map((shot, shotIndex) => ({
          ...shot,
          number: nextNumber + shotIndex,
        }));
        const activeStoryboard = activeSkills.get("storyboard")!;
        saveStoryboardBatch(projectId, jobId, newShots, {
          progress,
          message: `已保存第 ${episode.number} 集分镜片段 ${batchIndex + 1}/${batches.length}`,
          agentName: activeStoryboard.agent,
          skillId: activeStoryboard.id,
          toolName: "sqlite.append_storyboard_batch",
          provider: "SQLite 本地项目库",
          detail: `script-hash:${storyboardScriptHash(episode.script)}；新增 ${newShots.length} 镜；本集累计 ${episodeShots.length + newShots.length} 镜。`,
        });
        episodeShots.push(...newShots);
      }
      const activeStoryboard = activeSkills.get("storyboard")!;
      setJobProgress(jobId, {
        status: "running",
        stage: "storyboard_director",
        progress: 65 + Math.round(((index + 1) / episodeScripts.length) * 19),
        message: `已完成第 ${index + 1}/${episodeScripts.length} 集分镜`,
        agentName: activeStoryboard.agent,
        skillId: activeStoryboard.id,
        toolName: "llm.chat.completions",
        detail: `逐片段生成并校验了 ${episodeShots.length} 镜，已保存至本地项目。`,
      });
      return episodeShots;
    });
    const allShots = shotsByEpisode.flat() as PlannedShot[];
    recordTool(
      jobId,
      "storyboard_director",
      84,
      "sqlite.persist_storyboard",
      "镜头分镜已保存",
      `写入 SQLite：${allShots.length} 个镜头`,
    );

    setJobProgress(jobId, {
      status: "running",
      stage: "continuity_editor",
      progress: 88,
      message: "开始连续性与可拍性审稿",
    });
    const review = await runContinuityReview(
      jobId,
      {
        bible: plan.bible,
        creativeBrief: project.creativeBrief,
        characters: designedPlan.characters,
        episodes: episodeScripts,
        shots: allShots,
      },
      model,
      activeSkills.get("continuity-review")!,
    );
    updateProject(projectId, { status: "ready", review });
    recordTool(
      jobId,
      "continuity_editor",
      98,
      "sqlite.persist_continuity_report",
      "审稿报告已保存",
      "写入 SQLite：review_json",
    );
    setJobProgress(jobId, {
      status: "completed",
      stage: "completed",
      progress: 100,
      message: "真实模型创作完成；剧本、人物设定、分镜与审稿均已保存",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "创作流程失败";
    recordErrorLog({ module: "AI 创作", action: "creative-pipeline", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, {
      status: "failed",
      stage: "failed",
      progress: 100,
      message,
      error: message,
    });
    throw error;
  }
}

const resumableCreativeStages = new Set([
  "screenwriter",
  "storyboard_director",
  "continuity_editor",
]);

export function getCreativeResumeStage(job: JobRecord): string | null {
  if (job.kind !== "creative" || job.status !== "failed") return null;
  const lastRunning = [...job.events].reverse().find((event) => event.status === "running");
  return lastRunning && resumableCreativeStages.has(lastRunning.stage) ? lastRunning.stage : null;
}

export async function resumeCreativePipeline(
  projectId: string,
  jobId: string,
  sourceJobId: string,
): Promise<void> {
  try {
    let project = getProject(projectId);
    const sourceJob = getJob(sourceJobId);
    if (!project || !sourceJob || sourceJob.projectId !== projectId)
      throw new Error("无法读取待续跑的创作任务。");
    const episodeTargetDuration = project.targetDuration;
    let resumeStage = getCreativeResumeStage(sourceJob);
    if (!resumeStage) throw new Error("此阶段暂不支持续跑，请使用“重新生成项目”。");
    if (
      project.episodes.some(
        (episode) =>
          episode.script.trim() && !isScriptDurationValid(episode.script, episodeTargetDuration),
      )
    ) {
      throw new Error(
        "已保存的分集剧本超过短剧平台每集 60 秒上限。为保护现有内容，系统没有自动改写；请先在「分集剧本」中把超时剧本调整到 60 秒内，再继续生成分镜。",
      );
    }
    if (
      !project.storyBible ||
      !project.characters.length ||
      project.episodes.length !== project.episodeCount ||
      project.episodes.some((episode) => !episode.title.trim() || !episode.outline.trim())
    ) {
      throw new Error("已保存的故事、人物或分集大纲不完整，暂时无法安全续跑。");
    }
    if (resumeStage === "continuity_editor" && !project.shots.length)
      throw new Error("没有已保存的分镜可供审稿续跑。");

    const model = getModelProfile("text");
    if (!isTextProviderConfigured() || !model?.apiKey || !model.model)
      throw new Error("尚未启用文本模型；请先在「模型与工具」中配置并测试连接。");
    const activeSkills = new Map(
      creativeSkills.map((skill) => [skill.id, getCreativeSkill(skill.id)]),
    );
    updateProject(projectId, { status: "generating", generationMode: "ai", review: null });

    if (resumeStage === "screenwriter") {
      const activeScreenwriter = activeSkills.get("screenwriting")!;
      let completedScripts = project.episodes.filter((episode) => episode.script.trim()).length;
      const episodes = project.episodes;
      for (const episode of episodes) {
        if (episode.script.trim()) continue;
        const isFinalEpisode = episode.number === project.episodeCount;
        const previousEpisodeEnds = episodes
          .filter((item) => item.number < episode.number)
          .slice(-2)
          .map((item) => ({
            number: item.number,
            title: item.title,
            ending: item.cliffhanger,
            previousScriptEnding:
              episodes
                .find((candidate) => candidate.number === item.number)
                ?.script.slice(-1_500) ?? "",
          }));
        setJobProgress(jobId, {
          status: "running",
          stage: "screenwriter",
          progress: 30 + Math.round((completedScripts / episodes.length) * 20),
          message: `继续编写第 ${episode.number}/${episodes.length} 集剧本`,
          agentName: activeScreenwriter.agent,
          skillId: activeScreenwriter.id,
          toolName: "llm.chat.completions",
          provider: `${model.name} · ${model.model}`,
          detail: "已保留已完成分集，只补写尚未保存的剧本。",
        });
        const raw = await executeSkill<unknown>(
          jobId,
          "screenwriter",
          32,
          "screenwriting",
          `只写第 ${episode.number}/${project.episodeCount} 集的完整短视频剧本。先把当前集纲落实为“进入状态—主角目标—具体阻力—策略与反制—代价/信息变化—关键选择—退出状态”的因果链，再写成可表演、可剪辑的时间轴，不输出分析表。第一段尽快兑现开场 hook；每个时间段都必须有可见动作、声音或信息变化，推动人物关系、权力、风险或物理状态发生变化。关键转折须有事实依据，不能靠巧合救场、突然转念或临时新增规则、关系和反派。对白符合人物身份、关系及当下目的，不复述刚发生的动作、不解释观众已知信息，人物之间要有真实可听的声音差异。忠实遵循当前集的 hook、outline、foreshadowing、cliffhanger、故事圣经、人物动机及前集已发生事实。${isFinalEpisode ? "这是终集：解决核心矛盾并兑现主线承诺，可以留下情绪余韵或次要开放可能，不得把主线留给不存在的下一集。" : "这是连载集：兑现当集结果，下一集压力必须由本集行动或后果自然产生。"}按 ${project.targetDuration} 秒目标估算可表演的台词、动作、停顿和读字；不足时删减次要事件，不把台词压到无法演出。\n\n【强制时间轴格式】整集时间从 0 秒开始，到 ${project.targetDuration} 秒结束。按剧情动作拆成连续时间段，不能只写文学化场景或概括性段落；每段必须明确说明这几秒发生了什么，不能只用抽象情绪形容。格式示例：\n【0–4秒｜开场钩子】\n画面 / 动作：可被拍到的具体动作、人物位置、道具状态和变化。\n对白 / 旁白：角色名：台词；没有对白写“无”。\n声音 / 字幕：关键音效、环境声或屏幕文字；没有就写“无”。\n\n时间段起止值必须是全集累计秒数，第一段从 0 秒开始；前后段严格首尾相接、不得重叠或留空档，最后一段必须结束在 ${project.targetDuration} 秒。每段建议 2–8 秒，单段不超过 15 秒；全剧至少 3 段。不要把所有动作、对白压进一个时间段；不要为凑时长加无效停顿或重复对白。每段动作要可见、具体、能演，台词应符合人物身份和当下目的。关键物件须写清持有人和状态变化；地点与时间写在对应时间段的画面 / 动作里。只输出简体中文剧本正文所在的合法 JSON，JSON 只有 script 字段；script 中不要输出总结、评分、节拍表、分镜提示词或 Markdown 围栏。`,
          {
            direction: project.direction,
            creativeBrief: project.creativeBrief,
            storyBible: project.storyBible,
            characters: project.characters,
            episode: {
              ...episode,
              productionContract: {
                targetDurationSeconds: project.targetDuration,
                aspectRatio: project.aspectRatio,
                isFinalEpisode,
              },
            },
            previousEpisodeEnds,
            targetDuration: project.targetDuration,
          },
          model,
          activeScreenwriter,
          { streamTimeoutMs: SCRIPTWRITER_STREAM_TIMEOUT_MS },
        );
        const script = normalizeScript(raw, project.targetDuration);
        const current = getProject(projectId);
        const savedEpisode = current?.episodes.find((item) => item.number === episode.number);
        if (!savedEpisode) throw new Error(`找不到第 ${episode.number} 集，无法保存剧本。`);
        updateEpisodeScript(savedEpisode.id, script);
        completedScripts += 1;
        setJobProgress(jobId, {
          status: "running",
          stage: "screenwriter",
          progress: 30 + Math.round((completedScripts / episodes.length) * 20),
          message: `已完成 ${completedScripts}/${episodes.length} 集剧本`,
          agentName: activeScreenwriter.agent,
          skillId: activeScreenwriter.id,
          toolName: "llm.chat.completions",
          detail: "本集已单独保存，可从这里继续后续分镜。",
        });
      }
      project = getProject(projectId)!;
      if (!project) throw new Error("项目不存在，无法从分集剧本继续生成分镜。");
      resumeStage = "storyboard_director";
    }

    if (resumeStage === "storyboard_director") {
      const completeEpisodes = new Set<number>();
      const savedBatches = new Map<number, number>();
      for (const event of sourceJob.events) {
        const completed = event.message.match(/已完成第\s*(\d+)\/\d+ 集分镜/);
        if (completed) completeEpisodes.add(Number(completed[1]));
        const checkpoint = event.message.match(/已保存第\s*(\d+) 集分镜片段\s*(\d+)\/(\d+)/);
        if (checkpoint)
          savedBatches.set(
            Number(checkpoint[1]),
            Math.max(savedBatches.get(Number(checkpoint[1])) ?? 0, Number(checkpoint[2])),
          );
      }
      const latestActiveBatch = [...sourceJob.events]
        .reverse()
        .find(
          (event) =>
            event.stage === "storyboard_director" &&
            /正在(?:续)?生成第\s*\d+ 集分镜（片段\s*\d+\/\d+）/.test(event.message),
        )
        ?.message.match(/正在(?:续)?生成第\s*(\d+) 集分镜（片段\s*(\d+)\/(\d+)）/);
      const activeEpisodeNumber = latestActiveBatch ? Number(latestActiveBatch[1]) : null;
      const activeBatchNumber = latestActiveBatch ? Number(latestActiveBatch[2]) : null;
      const characters = project.characters;
      const episodes = project.episodes;

      for (const [episodeIndex, episode] of episodes.entries()) {
        if (completeEpisodes.has(episode.number)) continue;
        const batches = splitStoryboardScript(episode.script);
        if (!batches.length) throw new Error(`第 ${episode.number} 集剧本为空，无法生成分镜。`);
        const currentProject = getProject(projectId);
        if (!currentProject) throw new Error("项目不存在。");
        const existingShots = currentProject.shots.filter((shot) => shot.episodeId === episode.id);
        const savedBatchCount = savedBatches.get(episode.number) ?? 0;
        const lastCheckpoint = [...sourceJob.events]
          .reverse()
          .find((event) => event.message.startsWith(`已保存第 ${episode.number} 集分镜片段 `));
        const checkpointHash = lastCheckpoint?.detail?.match(/script-hash:([a-f0-9]+)/)?.[1];
        const scriptChangedSinceCheckpoint = Boolean(
          checkpointHash && checkpointHash !== storyboardScriptHash(episode.script),
        );
        const checkpointCannotBeVerified = savedBatchCount > 0 && !checkpointHash;
        let startBatchIndex =
          scriptChangedSinceCheckpoint || checkpointCannotBeVerified ? 0 : savedBatchCount;
        if (
          !scriptChangedSinceCheckpoint &&
          !checkpointCannotBeVerified &&
          activeEpisodeNumber === episode.number &&
          activeBatchNumber
        )
          startBatchIndex = Math.max(startBatchIndex, activeBatchNumber - 1);
        else if (
          (!savedBatchCount || scriptChangedSinceCheckpoint || checkpointCannotBeVerified) &&
          existingShots.length
        ) {
          // Without a durable checkpoint, existing rows could include manual edits; keep them intact.
          setJobProgress(jobId, {
            status: "running",
            stage: "storyboard_director",
            progress: 65 + Math.round(((episodeIndex + 1) / episodes.length) * 19),
            message: `已保留第 ${episode.number} 集现有分镜，跳过无法确认的片段`,
            detail: scriptChangedSinceCheckpoint
              ? "剧本在失败后已修改；为避免混用旧剧本分镜，本集现有分镜保持原样。"
              : "为避免覆盖或重复用户内容，本集已有分镜保持原样。",
          });
          continue;
        }

        const episodeShots = existingShots.map((shot) => ({
          episodeNumber: episode.number,
          number: shot.number,
          sceneTitle: shot.sceneTitle,
          description: shot.description,
          action: shot.action,
          composition: shot.composition,
          camera: shot.camera,
          dialogue: shot.dialogue,
          sound: shot.sound,
          imagePrompt: shot.imagePrompt,
          videoPrompt: shot.videoPrompt,
          duration: shot.duration,
        }));
        const activeStoryboard = activeSkills.get("storyboard")!;
        for (let batchIndex = startBatchIndex; batchIndex < batches.length; batchIndex += 1) {
          const batch = batches[batchIndex];
          const maxEpisodeShots = maxShotsForEpisode(project.targetDuration);
          if (episodeShots.length >= maxEpisodeShots)
            throw new Error(
              `第 ${episode.number} 集已达到 ${project.targetDuration} 秒规格下的分镜数量上限（每镜至少 ${MIN_SHOT_DURATION_SECONDS} 秒，最多 ${maxEpisodeShots} 镜）。`,
            );
          const batchTargetDuration = Math.max(
            2,
            Math.round((project.targetDuration * batch.script.length) / episode.script.length),
          );
          const progress = Math.min(
            83,
            65 + Math.floor(((episodeIndex + batchIndex / batches.length) / episodes.length) * 19),
          );
          setJobProgress(jobId, {
            status: "running",
            stage: "storyboard_director",
            progress,
            message: `正在续生成第 ${episode.number} 集分镜（片段 ${batchIndex + 1}/${batches.length}）`,
            agentName: activeStoryboard.agent,
            skillId: activeStoryboard.id,
            toolName: "llm.chat.completions",
            provider: `${model.name} · ${model.model}`,
            detail: `复用已保存的故事、人物、剧本和分镜，只处理尚未完成的片段；已有 ${episodeShots.length} 镜。`,
          });
          const normalized = await generateStoryboardBatch({
            episodeNumber: episode.number,
            episodeTitle: episode.title,
            project,
            characters,
            batch,
            batchIndex,
            totalBatches: batches.length,
            targetDuration: batchTargetDuration,
            precedingShots: episodeShots.slice(-4),
            jobId,
            progress,
            model,
            skill: activeStoryboard,
          });
          const shotDurationTotal = [...episodeShots, ...normalized].reduce(
            (sum, shot) => sum + shot.duration,
            0,
          );
          if (
            episodeShots.length + normalized.length > maxEpisodeShots ||
            shotDurationTotal > project.targetDuration
          ) {
            throw new Error(
              `第 ${episode.number} 集分镜累计 ${shotDurationTotal} 秒，超过单集 ${project.targetDuration} 秒上限；本批未保存，已保存分镜仍保留。`,
            );
          }
          const nextNumber = Math.max(0, ...episodeShots.map((shot) => shot.number)) + 1;
          const newShots = normalized.map((shot, index) => ({
            ...shot,
            number: nextNumber + index,
          }));
          saveStoryboardBatch(projectId, jobId, newShots, {
            progress,
            message: `已保存第 ${episode.number} 集分镜片段 ${batchIndex + 1}/${batches.length}`,
            agentName: activeStoryboard.agent,
            skillId: activeStoryboard.id,
            toolName: "sqlite.append_storyboard_batch",
            provider: "SQLite 本地项目库",
            detail: `script-hash:${storyboardScriptHash(episode.script)}；新增 ${newShots.length} 镜；本集累计 ${episodeShots.length + newShots.length} 镜。原有分镜和素材保持不变。`,
          });
          episodeShots.push(...newShots);
        }
        setJobProgress(jobId, {
          status: "running",
          stage: "storyboard_director",
          progress: 65 + Math.round(((episodeIndex + 1) / episodes.length) * 19),
          message: `已完成第 ${episodeIndex + 1}/${episodes.length} 集分镜`,
          agentName: activeStoryboard.agent,
          skillId: activeStoryboard.id,
          toolName: "sqlite.persist_storyboard_episode",
          detail: `本集已有分镜已保留，新增镜头已逐片段保存。`,
        });
      }
      recordTool(
        jobId,
        "storyboard_director",
        84,
        "sqlite.persist_storyboard_resume",
        "分镜续跑完成",
        "仅追加尚未完成的分镜片段；保留已有分镜与素材",
      );
    }

    const finalProject = getProject(projectId);
    if (!finalProject || !finalProject.storyBible)
      throw new Error("项目故事资料不完整，无法完成连续性审稿。");
    setJobProgress(jobId, {
      status: "running",
      stage: "continuity_editor",
      progress: 88,
      message: "开始连续性与可拍性审稿",
    });
    const review = await runContinuityReview(
      jobId,
      {
        bible: finalProject.storyBible,
        creativeBrief: finalProject.creativeBrief,
        characters: finalProject.characters,
        episodes: finalProject.episodes,
        shots: finalProject.shots,
      },
      model,
      activeSkills.get("continuity-review")!,
    );
    updateProject(projectId, { status: "ready", review });
    recordTool(
      jobId,
      "continuity_editor",
      98,
      "sqlite.persist_continuity_report",
      "审稿报告已保存",
      "写入 SQLite：review_json",
    );
    setJobProgress(jobId, {
      status: "completed",
      stage: "completed",
      progress: 100,
      message: "续跑完成；已保留既有故事、剧本、人物、分镜与生成素材",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "创作续跑失败";
    recordErrorLog({ module: "AI 创作", action: "creative-pipeline-resume", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, {
      status: "failed",
      stage: "failed",
      progress: 100,
      message,
      error: message,
    });
  }
}

export function enqueueCreativePipeline(
  projectId: string,
  options: { resumeFromJobId?: string } = {},
): string {
  const { job, created } = getOrCreateActiveJob(
    projectId,
    "creative",
    options.resumeFromJobId ? { resumeFromJobId: options.resumeFromJobId } : undefined,
  );
  if (created) {
    setJobProgress(job.id, {
      status: "queued",
      stage: "queued",
      progress: 0,
      message: "任务已进入创作队列",
    });
  }
  void import("./task-queue")
    .then(({ wakePersistentTaskQueue }) => wakePersistentTaskQueue())
    .catch(() => undefined);
  return job.id;
}

export async function runRenderJob(
  projectId: string,
  jobId: string,
  renderer: (
    onProgress: (message: string, toolName?: string, provider?: string) => void,
  ) => Promise<void>,
  providerName = "视频引擎",
): Promise<void> {
  try {
    const isComfyUI = providerName === "ComfyUI";
    setJobProgress(jobId, {
      status: "running",
      stage: "rendering",
      progress: 2,
      message: `已提交 ${providerName} 视频生成任务`,
      toolName: isComfyUI ? "comfyui.prompt" : "video_model.submit",
      provider: providerName,
    });
    await renderer(
      (
        message,
        toolName = isComfyUI ? "comfyui.history" : "video_model.status",
        provider = providerName,
      ) =>
        setJobProgress(jobId, {
          status: "running",
          stage: "rendering",
          progress: 50,
          message,
          toolName,
          provider,
        }),
    );
    updateProject(projectId, { status: "ready" });
    setJobProgress(jobId, {
      status: "completed",
      stage: "completed",
      progress: 100,
      message: "视频生成任务完成，已生成的片段保存在本地",
      toolName: isComfyUI ? "comfyui.view" : "video_model.download",
      provider: providerName,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "渲染失败";
    recordErrorLog({ module: "视频生成", action: "render-job", error: message });
    updateProject(projectId, { status: "failed" });
    setJobProgress(jobId, {
      status: "failed",
      stage: "failed",
      progress: 100,
      message,
      error: message,
    });
  }
}

export { sleep };
