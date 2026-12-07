import "server-only";
import { getJob, getProject } from "@/lib/database";
import { enqueueCreativePipeline, getCreativeResumeStage } from "@/lib/pipeline";
import { isScriptDurationValid, isTextProviderConfigured } from "@/lib/agents";
import { maxShotsForEpisode } from "@/lib/production-limits";
import { getCreativeStopAfter } from "@/lib/creative-workflow";

function result(
  body: {
    error?: string;
    code?: string;
    kind?: string;
    jobId?: string;
    resumedFrom?: string;
    mode?: string;
  },
  options: { status: number },
) {
  return { body, status: options.status };
}

export function queueCreativeGeneration(
  id: string,
  body: { resumeJobId?: string },
  billing: { userId?: string | null } = {},
) {
  if (!isTextProviderConfigured())
    return result(
      {
        error: "尚未分配文本模型，已为你跳转到模型厂商配置。",
        code: "MODEL_NOT_ASSIGNED",
        kind: "text",
      },
      { status: 409 },
    );
  const project = getProject(id);
  if (!project) return result({ error: "项目不存在" }, { status: 404 });
  if (project.jobs.some((job) => job.status === "queued" || job.status === "running"))
    return result({ error: "这个项目已有任务正在运行，请等待任务结束后再继续。" }, { status: 409 });
  if (typeof body.resumeJobId === "string" && body.resumeJobId) {
    const sourceJob = getJob(body.resumeJobId);
    if (!sourceJob || sourceJob.projectId !== id)
      return result({ error: "找不到这个项目的创作任务。" }, { status: 404 });
    if (project.jobs.find((job) => job.kind === "creative")?.id !== sourceJob.id)
      return result({ error: "创作阶段已更新，请刷新项目后继续。" }, { status: 409 });
    const resumeStage = getCreativeResumeStage(sourceJob, project.jobs);
    if (!resumeStage)
      return result(
        { error: "失败位置暂不支持续跑；可从项目操作中选择“重新生成项目”。" },
        { status: 409 },
      );
    if (
      !project.storyBible ||
      !project.characters.length ||
      project.episodes.length !== project.episodeCount ||
      project.episodes.some((episode) => !episode.title.trim() || !episode.outline.trim())
    ) {
      return result(
        { error: "已保存的故事、人物或分集大纲不完整，暂时无法安全续跑。" },
        { status: 409 },
      );
    }
    if (
      resumeStage !== "screenwriter" &&
      project.episodes.some((episode) => !episode.script.trim())
    ) {
      return result({ error: "已保存的分集剧本不完整，暂时无法从该阶段续跑。" }, { status: 409 });
    }
    if (
      project.episodes.some(
        (episode) =>
          episode.script.trim() && !isScriptDurationValid(episode.script, project.targetDuration),
      )
    ) {
      return result(
        {
          error:
            "已保存的分集剧本超过每集 60 秒上限或时间轴格式不完整。为保护现有内容，系统不会自动改写；请先在「分集剧本」中调整并保存，再继续生成。",
        },
        { status: 409 },
      );
    }
    if (resumeStage !== "screenwriter") {
      const overLimitEpisode = project.episodes.find((episode) => {
        const shots = project.shots.filter((shot) => shot.episodeId === episode.id);
        return (
          shots.length > maxShotsForEpisode(project.targetDuration) ||
          shots.reduce((sum, shot) => sum + shot.duration, 0) > project.targetDuration
        );
      });
      if (overLimitEpisode) {
        return result(
          {
            error: `第 ${overLimitEpisode.number} 集现有分镜超出 60 秒规格。现有分镜未被删除；请通过「重新生成项目」重做整套资产，或先手动整理分镜后再续跑。`,
          },
          { status: 409 },
        );
      }
    }
    if (resumeStage === "continuity_editor" && !project.shots.length)
      return result({ error: "没有已保存的分镜可供审稿续跑。" }, { status: 409 });
    const jobId = enqueueCreativePipeline(id, {
      resumeFromJobId: sourceJob.id,
      stopAfter: getCreativeStopAfter(sourceJob),
      billedUserId: billing.userId || undefined,
    });
    return result({ jobId, resumedFrom: resumeStage, mode: "ai" }, { status: 202 });
  }
  const jobId = enqueueCreativePipeline(id, {
    billedUserId: billing.userId || undefined,
  });
  return result({ jobId, mode: "ai" }, { status: 202 });
}
