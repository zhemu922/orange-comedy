import "server-only";

import { db, createJob, getProject, setJobProgress, updateProject } from "@/lib/database";
import { comfyVideoConfigured, videoModelConfigured } from "@/lib/media";
import type { VideoRenderInput } from "@/lib/request-validation";
import { wakePersistentTaskQueue } from "@/lib/task-queue";

function result(
  body: { error?: string; code?: string; kind?: string; jobId?: string; shotCount?: number },
  status: number,
) {
  return { body, status };
}

export function queueVideoGeneration(
  id: string,
  input: VideoRenderInput,
  billing: { billedUserId?: string | null; billedSeconds?: number | null } = {},
) {
  const project = getProject(id);
  if (!project) return result({ error: "项目不存在" }, 404);
  if (project.jobs.some((job) => job.status === "queued" || job.status === "running"))
    return result({ error: "项目已有任务运行中，请等待完成后再生成视频。" }, 409);
  if (input.episodeId && !project.episodes.some((episode) => episode.id === input.episodeId))
    return result({ error: "分集不属于当前项目。" }, 400);
  const scope = project.shots.filter(
    (shot) => !input.episodeId || shot.episodeId === input.episodeId,
  );
  if (!scope.length) return result({ error: "请先完成本集剧本和分镜。" }, 409);
  if (input.shotIds?.some((id) => !scope.some((shot) => shot.id === id)))
    return result({ error: "选择的镜头不属于当前项目或分集。" }, 400);
  const selected = input.shotIds ? new Set(input.shotIds) : null;
  const shots = scope.filter((shot) => !selected || selected.has(shot.id));
  const skipExisting = input.skipExisting ?? !selected;
  const pending = input.assembleOnly
    ? []
    : shots.filter((shot) => !skipExisting || !shot.videoPath);
  if (input.assembleOnly && scope.some((shot) => !shot.videoPath))
    return result({ error: "本集还有未生成的视频镜头，请先补齐片段。" }, 409);
  const provider = input.provider ?? (comfyVideoConfigured() ? "comfyui" : "video-model");
  if (pending.length && provider === "comfyui" && !comfyVideoConfigured())
    return result({ error: "请先在厂商设置中配置并启用 ComfyUI 视频工作流。" }, 409);
  if (pending.length && provider === "video-model" && !videoModelConfigured())
    return result(
      {
        error: "尚未分配视频模型，请前往创作配置选择模型。",
        code: "MODEL_NOT_ASSIGNED",
        kind: "video",
      },
      409,
    );
  const enqueue = db.transaction(() => {
    const job = createJob(id, "video_render", {
      provider,
      shotIds: shots.map((shot) => shot.id),
      episodeId: input.episodeId,
      skipExisting,
      assembleOnly: input.assembleOnly === true,
      billedUserId: billing.billedUserId ?? null,
      billedSeconds: billing.billedSeconds ?? null,
    });
    updateProject(id, { status: "generating" });
    setJobProgress(job.id, {
      status: "queued",
      stage: "queued",
      progress: 0,
      message: pending.length
        ? `已排队，等待生成 ${pending.length} 个镜头`
        : "已排队，等待合成已保存的视频片段",
    });
    return job;
  });
  const job = enqueue.immediate();
  wakePersistentTaskQueue();
  return result({ jobId: job.id, shotCount: pending.length }, 202);
}
