import "server-only";

import {
  isTextProviderConfigured,
  normalizeStoryPlan,
  type PlannedShot,
  type StoryPlan,
} from "@/lib/agents";
import {
  getProject,
  getJob,
  replaceCharacters,
  replaceEpisodes,
  saveEpisodeOutline,
  saveStoryboardBatch,
  setJobProgress,
  updateProject,
  updateEpisodeScript,
} from "@/lib/database";
import { recordErrorLog } from "@/lib/error-logs";
import { getModelProfile } from "@/lib/model-settings";
import {
  MAX_EPISODE_DURATION_SECONDS,
  MIN_SHOT_DURATION_SECONDS,
  maxShotsForEpisode,
} from "@/lib/production-limits";
import { storyboardBatchDuration } from "@/lib/storyboard-timing";
import type { ProjectRecord } from "@/lib/types";

import { mapWithConcurrency } from "./concurrency";
import { saveCreativeCheckpoint } from "./creative-checkpoint";
import { runContinuityReview } from "./continuity-review";
import { recordTool } from "./pipeline-progress";
import { writeEpisodeScript } from "./screenwriting";
import { executeSkill, matchedPipelineSkill } from "./skill-execution";
import { generateStoryboardBatch, splitStoryboardScript, storyboardScriptHash } from "./storyboard";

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
    const projectForAgents = { ...project, generationMode: "ai" } as ProjectRecord;
    const skillStory = () => matchedPipelineSkill("story-architecture", project);
    const skillCharacters = () => matchedPipelineSkill("character-design", project);
    const skillScript = () => matchedPipelineSkill("screenwriting", project, { field: "script" });
    const skillBoard = () => matchedPipelineSkill("storyboard", project, { field: "still video" });
    const skillReview = () => matchedPipelineSkill("continuity-review", project);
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
      skillStory(),
    );
    const foundation = normalizeStoryPlan(foundationRaw, projectForAgents, {
      requireEpisodeOutlines: false,
      requireCharacters: false,
    });
    const plan: StoryPlan = { ...foundation, episodes: [], characters: [] };
    updateProject(projectId, { storyBible: plan.bible });
    // A fresh run is explicitly requested; subsequent checkpoints retain stable episode IDs.
    replaceEpisodes(projectId, []);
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
        skillStory(),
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
      saveEpisodeOutline(projectId, normalizedEpisode);
      setJobProgress(jobId, {
        status: "running",
        stage: "story_architect",
        progress,
        message: `已保存第 ${episodeNumber}/${project.episodeCount} 集大纲`,
        agentName: skillStory().agent,
        skillId: skillStory().id,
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
      skillCharacters(),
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

    if (getJob(jobId)?.payload?.workflow === "guided") {
      saveCreativeCheckpoint(projectId, jobId, "awaiting_story_review");
      return;
    }

    setJobProgress(jobId, {
      status: "running",
      stage: "screenwriter",
      progress: 30,
      message: "开始逐集编剧",
    });
    let completedScripts = 0;
    const episodeScriptsCheckpoint = new Map<number, string>();
    const episodeScripts = await mapWithConcurrency(plan.episodes, 1, async (episode) => {
      const previousEpisodeEnds = plan.episodes
        .filter((item) => item.number < episode.number)
        .slice(-2)
        .map((item) => ({
          number: item.number,
          title: item.title,
          ending: item.cliffhanger,
          previousScriptEnding: episodeScriptsCheckpoint.get(item.number)?.slice(-1_500) ?? "",
        }));
      const script = await writeEpisodeScript({
        jobId,
        project,
        episode,
        storyBible: plan.bible,
        characters: plan.characters,
        previousEpisodeEnds,
        model,
        skill: skillScript(),
      });
      completedScripts += 1;
      episodeScriptsCheckpoint.set(episode.number, script);
      const savedEpisode = loadProject().episodes.find((item) => item.number === episode.number);
      if (!savedEpisode) throw new Error(`找不到第 ${episode.number} 集，无法保存剧本。`);
      updateEpisodeScript(savedEpisode.id, script);
      const progress = 30 + Math.round((completedScripts / plan.episodes.length) * 20);
      const activeScreenwriter = skillScript();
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
      const batches = splitStoryboardScript(episode.script, project.targetDuration);
      if (!batches.length) throw new Error(`第 ${episode.number} 集剧本为空，无法生成分镜。`);
      const episodeShots: PlannedShot[] = [];
      for (const [batchIndex, batch] of batches.entries()) {
        const maxEpisodeShots = maxShotsForEpisode(project.targetDuration);
        if (episodeShots.length >= maxEpisodeShots)
          throw new Error(
            `第 ${episode.number} 集已达到 ${project.targetDuration} 秒规格下的分镜数量上限（每镜至少 ${MIN_SHOT_DURATION_SECONDS} 秒，最多 ${maxEpisodeShots} 镜）。`,
          );
        const batchTargetDuration = storyboardBatchDuration(
          batches,
          batchIndex,
          project.targetDuration,
          episodeShots.reduce((sum, shot) => sum + shot.duration, 0),
          episode.number,
        );
        const progress =
          65 + Math.floor(((index + batchIndex / batches.length) / episodeScripts.length) * 19);
        setJobProgress(jobId, {
          status: "running",
          stage: "storyboard_director",
          progress,
          message: `正在生成第 ${episode.number} 集分镜（片段 ${batchIndex + 1}/${batches.length}）`,
          agentName: skillBoard().agent,
          skillId: skillBoard().id,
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
          skill: skillBoard(),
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
        const activeStoryboard = skillBoard();
        saveStoryboardBatch(projectId, jobId, newShots, {
          progress,
          message: `已保存第 ${episode.number} 集分镜片段 ${batchIndex + 1}/${batches.length}`,
          agentName: activeStoryboard.agent,
          skillId: activeStoryboard.id,
          toolName: "sqlite.append_storyboard_batch",
          provider: "SQLite 本地项目库",
          detail: `script-hash:${storyboardScriptHash(episode.script)}；batch-plan:v2；新增 ${newShots.length} 镜；本集累计 ${episodeShots.length + newShots.length} 镜、${shotDurationTotal}/${project.targetDuration} 秒。`,
        });
        episodeShots.push(...newShots);
      }
      const activeStoryboard = skillBoard();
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
      skillReview(),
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
