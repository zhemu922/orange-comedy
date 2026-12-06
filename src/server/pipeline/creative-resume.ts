import "server-only";

import { isScriptDurationValid, isTextProviderConfigured } from "@/lib/agents";
import {
  getJob,
  getProject,
  saveStoryboardBatch,
  setJobProgress,
  updateEpisodeScript,
  updateProject,
} from "@/lib/database";
import { recordErrorLog } from "@/lib/error-logs";
import { getModelProfile } from "@/lib/model-settings";
import { MIN_SHOT_DURATION_SECONDS, maxShotsForEpisode } from "@/lib/production-limits";
import {
  rebalancePendingStoryboardBatches,
  storyboardBatchDuration,
} from "@/lib/storyboard-timing";
import { getCreativeResumeStage } from "@/lib/creative-workflow";
import { saveCreativeCheckpoint } from "./creative-checkpoint";

import { runContinuityReview } from "./continuity-review";
import { recordTool } from "./pipeline-progress";
import { writeEpisodeScript } from "./screenwriting";
import { matchedPipelineSkill } from "./skill-execution";
import { generateStoryboardBatch, splitStoryboardScript, storyboardScriptHash } from "./storyboard";

export { getCreativeResumeStage } from "@/lib/creative-workflow";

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
    let resumeStage = getCreativeResumeStage(sourceJob, project.jobs);
    const currentJob = getJob(jobId);
    const guided = currentJob?.payload?.workflow === "guided";
    const firstEpisodeOnly = guided && currentJob?.payload?.stopAfter === "first_episode";
    if (!resumeStage) throw new Error("此阶段暂不支持续跑，请使用“重新生成项目”。");
    if (
      project.episodes.some(
        (episode) =>
          episode.script.trim() && !isScriptDurationValid(episode.script, episodeTargetDuration),
      )
    ) {
      throw new Error(
        `已保存的分集剧本时间轴不完整，或与本集 ${episodeTargetDuration} 秒目标不一致。为保护现有内容，系统没有自动改写；请先在「分集剧本」中调整时间轴，使其从 0 秒连续覆盖到 ${episodeTargetDuration} 秒，再继续生成分镜。`,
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
    const skillScript = () => matchedPipelineSkill("screenwriting", project!, { field: "script" });
    const skillBoard = () => matchedPipelineSkill("storyboard", project!, { field: "still video" });
    const skillReview = () => matchedPipelineSkill("continuity-review", project!);
    updateProject(projectId, { status: "generating", generationMode: "ai", review: null });

    if (resumeStage === "screenwriter") {
      const activeScreenwriter = skillScript();
      let completedScripts = project.episodes.filter((episode) => episode.script.trim()).length;
      const episodes = project.episodes;
      for (const episode of episodes) {
        if (firstEpisodeOnly && episode.id !== episodes[0]?.id) break;
        if (episode.script.trim()) continue;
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
        const script = await writeEpisodeScript({
          jobId,
          project,
          episode,
          storyBible: project.storyBible!,
          characters: project.characters,
          previousEpisodeEnds,
          model,
          skill: activeScreenwriter,
        });
        const current = getProject(projectId);
        const savedEpisode = current?.episodes.find((item) => item.number === episode.number);
        if (!savedEpisode) throw new Error(`找不到第 ${episode.number} 集，无法保存剧本。`);
        updateEpisodeScript(savedEpisode.id, script);
        episode.script = script;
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
        if (firstEpisodeOnly) break;
      }
      project = getProject(projectId)!;
      if (!project) throw new Error("项目不存在，无法从分集剧本继续生成分镜。");
      if (guided) {
        saveCreativeCheckpoint(
          projectId,
          jobId,
          project.episodes.every((episode) => episode.script.trim())
            ? "awaiting_scripts_review"
            : "awaiting_first_episode_review",
        );
        return;
      }
      resumeStage = "storyboard_director";
    }

    if (resumeStage === "storyboard_director") {
      // Repeated retries must retain checkpoints from every preceding attempt.
      const attempts = [sourceJob];
      const visited = new Set([sourceJob.id]);
      let ancestorId = sourceJob.payload?.resumeFromJobId;
      while (typeof ancestorId === "string" && !visited.has(ancestorId)) {
        const ancestor = getJob(ancestorId);
        if (!ancestor || ancestor.projectId !== projectId || ancestor.kind !== "creative") break;
        visited.add(ancestorId);
        attempts.unshift(ancestor);
        ancestorId = ancestor.payload?.resumeFromJobId;
      }
      const checkpointEvents = attempts.flatMap((attempt) => attempt.events);
      const savedBatches = new Map<number, number>();
      for (const event of checkpointEvents) {
        const checkpoint = event.message.match(/已保存第\s*(\d+) 集分镜片段\s*(\d+)\/(\d+)/);
        if (checkpoint)
          savedBatches.set(
            Number(checkpoint[1]),
            Math.max(savedBatches.get(Number(checkpoint[1])) ?? 0, Number(checkpoint[2])),
          );
      }
      const latestActiveBatch = [...checkpointEvents]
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
        const lastCheckpoint = [...checkpointEvents]
          .reverse()
          .find((event) => event.message.startsWith(`已保存第 ${episode.number} 集分镜片段 `));
        const usesCurrentBatchPlan =
          !lastCheckpoint || lastCheckpoint.detail?.includes("batch-plan:v2");
        let batches = splitStoryboardScript(
          episode.script,
          usesCurrentBatchPlan ? project.targetDuration : undefined,
        );
        if (!batches.length) throw new Error(`第 ${episode.number} 集剧本为空，无法生成分镜。`);
        const currentProject = getProject(projectId);
        if (!currentProject) throw new Error("项目不存在。");
        const existingShots = currentProject.shots.filter((shot) => shot.episodeId === episode.id);
        const savedBatchCount = savedBatches.get(episode.number) ?? 0;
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
        if (!existingShots.length) startBatchIndex = 0;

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
        const activeStoryboard = skillBoard();
        const savedDuration = episodeShots.reduce((sum, shot) => sum + shot.duration, 0);
        if (savedDuration === project.targetDuration) {
          setJobProgress(jobId, {
            status: "running",
            stage: "storyboard_director",
            progress: 65 + Math.round(((episodeIndex + 1) / episodes.length) * 19),
            message: `已完成第 ${episodeIndex + 1}/${episodes.length} 集分镜`,
            agentName: activeStoryboard.agent,
            skillId: activeStoryboard.id,
            toolName: "sqlite.persist_storyboard_episode",
            detail: "检测到本集分镜已达到目标时长，保留已有内容并继续后续集数。",
          });
          continue;
        }
        if (startBatchIndex >= batches.length) {
          if (savedDuration > 0 && savedDuration < project.targetDuration) {
            setJobProgress(jobId, {
              status: "running",
              stage: "storyboard_director",
              progress: 65 + Math.round(((episodeIndex + 1) / episodes.length) * 19),
              message: `已完成第 ${episodeIndex + 1}/${episodes.length} 集分镜`,
              agentName: activeStoryboard.agent,
              skillId: activeStoryboard.id,
              toolName: "sqlite.persist_storyboard_episode",
              detail: `本集已保存 ${savedDuration}/${project.targetDuration} 秒，未超过时长上限；没有待生成片段，保留现有分镜并继续后续阶段。`,
            });
            continue;
          }
          const missingDuration = project.targetDuration - savedDuration;
          throw new Error(
            `第 ${episode.number} 集已保存分镜为 ${savedDuration}/${project.targetDuration} 秒，但对应片段已全部生成，当前还缺 ${missingDuration} 秒。系统不会自动改写已保存镜头；请在「分镜关键帧」编辑合适镜头的时长（单镜最多 15 秒），补足 ${missingDuration} 秒并保存后，再点击“从中断处继续”。`,
          );
        }
        batches = rebalancePendingStoryboardBatches(
          batches,
          startBatchIndex,
          project.targetDuration - savedDuration,
        );
        for (let batchIndex = startBatchIndex; batchIndex < batches.length; batchIndex += 1) {
          const batch = batches[batchIndex];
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
            detail: `script-hash:${storyboardScriptHash(episode.script)}；${usesCurrentBatchPlan ? "batch-plan:v2；" : ""}新增 ${newShots.length} 镜；本集累计 ${episodeShots.length + newShots.length} 镜、${shotDurationTotal}/${project.targetDuration} 秒。原有分镜和素材保持不变。`,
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
