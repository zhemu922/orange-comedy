import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getJob, getProject } from "@/lib/database";
import { enqueueCreativePipeline, getCreativeResumeStage } from "@/lib/pipeline";
import { isScriptDurationValid, isTextProviderConfigured } from "@/lib/agents";
import { maxShotsForEpisode } from "@/lib/production-limits";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  if (!isTextProviderConfigured())
    return NextResponse.json(
      {
        error: "尚未分配文本模型，已为你跳转到模型厂商配置。",
        code: "MODEL_NOT_ASSIGNED",
        kind: "text",
      },
      { status: 409 },
    );
  const { id } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as { resumeJobId?: unknown };
  if (typeof body.resumeJobId === "string" && body.resumeJobId) {
    if (
      project.jobs.some(
        (job) => job.kind === "creative" && (job.status === "queued" || job.status === "running"),
      )
    ) {
      return NextResponse.json(
        { error: "这个项目已有创作任务正在运行，请等待任务结束后再继续。" },
        { status: 409 },
      );
    }
    const sourceJob = getJob(body.resumeJobId);
    if (!sourceJob || sourceJob.projectId !== id)
      return NextResponse.json({ error: "找不到这个项目的失败任务。" }, { status: 404 });
    const resumeStage = getCreativeResumeStage(sourceJob);
    if (!resumeStage)
      return NextResponse.json(
        { error: "失败位置暂不支持续跑；可从项目操作中选择“重新生成项目”。" },
        { status: 409 },
      );
    if (
      !project.storyBible ||
      !project.characters.length ||
      project.episodes.length !== project.episodeCount ||
      project.episodes.some((episode) => !episode.title.trim() || !episode.outline.trim())
    ) {
      return NextResponse.json(
        { error: "已保存的故事、人物或分集大纲不完整，暂时无法安全续跑。" },
        { status: 409 },
      );
    }
    if (
      resumeStage !== "screenwriter" &&
      project.episodes.some((episode) => !episode.script.trim())
    ) {
      return NextResponse.json(
        { error: "已保存的分集剧本不完整，暂时无法从该阶段续跑。" },
        { status: 409 },
      );
    }
    if (
      project.episodes.some(
        (episode) =>
          episode.script.trim() && !isScriptDurationValid(episode.script, project.targetDuration),
      )
    ) {
      return NextResponse.json(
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
        return NextResponse.json(
          {
            error: `第 ${overLimitEpisode.number} 集现有分镜超出 60 秒规格。现有分镜未被删除；请通过「重新生成项目」重做整套资产，或先手动整理分镜后再续跑。`,
          },
          { status: 409 },
        );
      }
    }
    if (resumeStage === "continuity_editor" && !project.shots.length)
      return NextResponse.json({ error: "没有已保存的分镜可供审稿续跑。" }, { status: 409 });
    const jobId = enqueueCreativePipeline(id, { resumeFromJobId: sourceJob.id });
    return NextResponse.json({ jobId, resumedFrom: resumeStage, mode: "ai" }, { status: 202 });
  }
  const jobId = enqueueCreativePipeline(id);
  return NextResponse.json({ jobId, mode: "ai" }, { status: 202 });
}
