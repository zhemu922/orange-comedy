import "server-only";

import {
  createJob,
  getJob,
  getProject,
  setJobProgress,
  updateCharacterImage,
  updateEpisodeVideo,
  updateProject,
  updateShotMedia,
} from "@/lib/database";
import { chargeJobMediaCost, estimateVideoSeconds } from "@/lib/cost-ledger";
import type { JobRecord } from "@/lib/types";
import {
  generateImage,
  assembleFinalVideo,
  comfyVideoConfigured,
  ffmpegAvailable,
  renderShotWithComfyUI,
  renderShotWithVideoModel,
  videoModelConfigured,
} from "@/lib/media";
import { getDirectVideoModelConfig, getModelProfile } from "@/lib/model-settings";
import { recordErrorLog } from "@/lib/error-logs";
import { runRenderJob } from "@/lib/pipeline";

function readBilledUserId(payload: Record<string, unknown> | null | undefined): string | null {
  return typeof payload?.billedUserId === "string" ? payload.billedUserId : null;
}

export async function runQueuedMediaJob(job: JobRecord) {
  const project = getProject(job.projectId);
  if (!project) throw new Error("项目不存在，无法执行媒体任务。");
  if (job.kind === "character_image") {
    const characterId = typeof job.payload?.characterId === "string" ? job.payload.characterId : "";
    const character = project.characters.find((item) => item.id === characterId);
    const model = getModelProfile("image");
    if (!character || !model?.apiKey || !model.model)
      throw new Error("人物或图片模型配置已不存在；请检查项目与模型设置后重试。");
    try {
      setJobProgress(job.id, {
        status: "running",
        stage: "character_image",
        progress: 10,
        message: `请求生成角色参考图：${character.name}`,
        agentName: "角色视觉制作工具",
        toolName: "images.generations",
        provider: `${model.name} · ${model.model}`,
      });
      const imagePath = await generateImage(
        `${character.turnaroundPrompt}\n角色：${character.visualDescription}\n服装：${character.costume}\n负向约束：${character.negativePrompt}\n统一画风：${project.storyBible?.visualContract ?? project.visualStyle}`,
      );
      updateCharacterImage(characterId, imagePath);
      setJobProgress(job.id, {
        status: "completed",
        stage: "completed",
        progress: 100,
        message: `角色参考图已保存：${character.name}`,
        agentName: "角色视觉制作工具",
        toolName: "sqlite.persist_character_image",
        provider: "SQLite 本地项目库",
        detail: imagePath,
      });
      chargeJobMediaCost({
        jobId: job.id,
        billedUserId: readBilledUserId(job.payload),
        projectId: job.projectId,
        category: "image",
        quantity: 1,
        provider: model.name,
        model: model.model,
        note: `图像入账 · 角色参考图 · ${character.name}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "角色图生成失败";
      recordErrorLog({ module: "图片生成", action: "character-image", error: message });
      setJobProgress(job.id, {
        status: "failed",
        stage: "failed",
        progress: 100,
        message,
        error: message,
        toolName: "images.generations",
        provider: `${model.name} · ${model.model}`,
      });
    }
    return;
  }
  if (job.kind === "shot_image") {
    const shotId = typeof job.payload?.shotId === "string" ? job.payload.shotId : "";
    const shot = project.shots.find((item) => item.id === shotId);
    const model = getModelProfile("image");
    if (!shot || !model?.apiKey || !model.model)
      throw new Error("分镜或图片模型配置已不存在；请检查项目与模型设置后重试。");
    try {
      setJobProgress(job.id, {
        status: "running",
        stage: "shot_image",
        progress: 10,
        message: `请求生成分镜关键帧：${shot.sceneTitle}`,
        agentName: "分镜关键帧工具",
        toolName: "images.generations",
        provider: `${model.name} · ${model.model}`,
      });
      const imagePath = await generateImage(
        `${shot.imagePrompt}\n统一画风：${project.storyBible?.visualContract ?? project.visualStyle}`,
      );
      updateShotMedia(shotId, "image", imagePath);
      setJobProgress(job.id, {
        status: "completed",
        stage: "completed",
        progress: 100,
        message: `分镜关键帧已保存：${shot.sceneTitle}`,
        agentName: "分镜关键帧工具",
        toolName: "sqlite.persist_shot_image",
        provider: "SQLite 本地项目库",
        detail: imagePath,
      });
      chargeJobMediaCost({
        jobId: job.id,
        billedUserId: readBilledUserId(job.payload),
        projectId: job.projectId,
        category: "image",
        quantity: 1,
        provider: model.name,
        model: model.model,
        note: `图像入账 · 分镜关键帧 · ${shot.sceneTitle}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "分镜图生成失败";
      recordErrorLog({ module: "图片生成", action: "shot-image", error: message });
      setJobProgress(job.id, {
        status: "failed",
        stage: "failed",
        progress: 100,
        message,
        error: message,
        toolName: "images.generations",
        provider: `${model.name} · ${model.model}`,
      });
    }
    return;
  }
  if (job.kind !== "video_render") throw new Error(`未知媒体任务类型：${job.kind}`);

  const provider =
    job.payload?.provider === "video-model" || job.payload?.provider === "comfyui"
      ? job.payload.provider
      : comfyVideoConfigured()
        ? "comfyui"
        : "video-model";
  const requested = Array.isArray(job.payload?.shotIds)
    ? job.payload.shotIds.filter((value): value is string => typeof value === "string")
    : [];
  const selected = requested.length ? new Set(requested) : null;
  const episodeId = typeof job.payload?.episodeId === "string" ? job.payload.episodeId : undefined;
  if (episodeId && !project.episodes.some((episode) => episode.id === episodeId))
    throw new Error("原任务的分集已不存在，请刷新项目后重新选择。");
  const scope = project.shots.filter((shot) => !episodeId || shot.episodeId === episodeId);
  if (requested.some((id) => !scope.some((shot) => shot.id === id)))
    throw new Error("原任务的镜头范围已变化，已停止生成以保护现有内容。");
  if (!scope.length) throw new Error("没有可处理的镜头。");
  const skipExisting = job.payload?.skipExisting === true;
  const assembleOnly = job.payload?.assembleOnly === true;
  const shots = assembleOnly
    ? []
    : scope.filter(
        (shot) => (!selected || selected.has(shot.id)) && (!skipExisting || !shot.videoPath),
      );
  if (shots.length && provider === "comfyui" && !comfyVideoConfigured())
    throw new Error("ComfyUI 配置已失效，请检查视频工作流后重试。");
  if (shots.length && provider === "video-model" && !videoModelConfigured())
    throw new Error("视频模型配置已失效，请检查模型分配后重试。");
  const providerLabel =
    provider === "comfyui" ? "ComfyUI" : (getDirectVideoModelConfig()?.name ?? "视频模型");
  const billedSecondsRaw = Number(job.payload?.billedSeconds);
  const billedSeconds =
    Number.isFinite(billedSecondsRaw) && billedSecondsRaw > 0
      ? Math.round(billedSecondsRaw)
      : estimateVideoSeconds(
          shots.length ? shots : scope.filter((shot) => !selected || selected.has(shot.id)),
        );
  await runRenderJob(
    project.id,
    job.id,
    async (onProgress) => {
      for (let index = 0; index < shots.length; index += 1) {
        const shot = shots[index];
        onProgress(`正在生成第 ${index + 1}/${shots.length} 个镜头：${shot.sceneTitle}`);
        const path =
          provider === "comfyui"
            ? await renderShotWithComfyUI(shot, onProgress)
            : await renderShotWithVideoModel(shot, project.aspectRatio, onProgress);
        updateShotMedia(shot.id, "video", path);
        setJobProgress(job.id, {
          status: "running",
          stage: "rendering",
          progress: Math.floor(((index + 1) / shots.length) * 95),
          message: `已生成 ${index + 1}/${shots.length} 个镜头`,
          toolName: provider === "comfyui" ? "comfyui.view" : "video_model.download",
          provider: providerLabel,
        });
      }
      if (!(await ffmpegAvailable())) {
        if (assembleOnly) throw new Error("没有找到 FFmpeg，无法合成视频；已保存的片段仍保留。");
        onProgress(
          "逐镜头视频已保存在本地；当前环境没有 FFmpeg，因此暂未合成为单个 MP4。",
          "video_model.local_save",
          providerLabel,
        );
        return;
      }
      const latestProject = getProject(project.id);
      const latestShots =
        latestProject?.shots.filter((shot) => !episodeId || shot.episodeId === episodeId) ?? [];
      const paths = latestShots
        .map((shot) => shot.videoPath)
        .filter((path): path is string => Boolean(path));
      if (latestShots.length && paths.length === latestShots.length) {
        onProgress("镜头素材齐备，FFmpeg 正在合成为单个成片文件", "ffmpeg.concat", "FFmpeg");
        const finalVideoPath = await assembleFinalVideo(paths, project.aspectRatio);
        if (episodeId) updateEpisodeVideo(episodeId, finalVideoPath);
        else updateProject(project.id, { finalVideoPath });
      } else {
        if (assembleOnly) throw new Error("分集镜头已变化，请刷新后补齐片段再合成。");
        onProgress(
          "所选视频片段已保存在本地；完整镜头齐备后可生成整片。",
          "video_model.local_save",
          providerLabel,
        );
      }
    },
    providerLabel,
  );
  const finished = getJob(job.id);
  if (finished?.status === "completed") {
    const videoModel = getDirectVideoModelConfig();
    chargeJobMediaCost({
      jobId: job.id,
      billedUserId: readBilledUserId(job.payload),
      projectId: job.projectId,
      category: "video",
      quantity: billedSeconds,
      provider: providerLabel,
      model: videoModel?.model ?? null,
      note: `视频入账 · 按分镜时长约 ${billedSeconds} 秒`,
    });
  }
}

export function queueImageJob(
  projectId: string,
  kind: "character_image" | "shot_image",
  assetId: string,
  extraPayload: Record<string, unknown> = {},
): string {
  return createJob(projectId, kind, {
    ...(kind === "character_image" ? { characterId: assetId } : { shotId: assetId }),
    ...extraPayload,
  }).id;
}

export function queueAssetImageJob(input: {
  projectId: string;
  kind: "character_image" | "shot_image";
  assetId: string;
  message: string;
  billedUserId?: string | null;
}): string {
  const jobId = queueImageJob(input.projectId, input.kind, input.assetId, {
    billedUserId: input.billedUserId ?? null,
  });
  setJobProgress(jobId, {
    status: "queued",
    stage: "queued",
    progress: 0,
    message: input.message,
    toolName: "sqlite.enqueue_media_job",
    provider: "SQLite 持久化任务队列",
  });
  return jobId;
}
