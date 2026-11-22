import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { createJob, getProject, setJobProgress, updateProject } from "@/lib/database";
import { comfyVideoConfigured, videoModelConfigured } from "@/lib/media";
import { getDirectVideoModelConfig } from "@/lib/model-settings";
import { wakePersistentTaskQueue } from "@/lib/task-queue";

export const runtime = "nodejs";
export const maxDuration = 900;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    provider?: unknown;
    shotIds?: unknown;
  };
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  if (!project.shots.length)
    return NextResponse.json({ error: "请先生成剧本和分镜" }, { status: 409 });
  const requestedIds = Array.isArray(body.shotIds) ? body.shotIds : null;
  if (
    requestedIds &&
    (requestedIds.length === 0 ||
      requestedIds.length > project.shots.length ||
      requestedIds.some((shotId) => typeof shotId !== "string"))
  ) {
    return NextResponse.json({ error: "镜头选择无效，请刷新后重试。" }, { status: 400 });
  }
  const selectedIds = requestedIds ? new Set(requestedIds as string[]) : null;
  if (selectedIds && selectedIds.size !== requestedIds?.length)
    return NextResponse.json({ error: "镜头列表包含重复项。" }, { status: 400 });
  if (
    selectedIds &&
    [...selectedIds].some((shotId) => !project.shots.some((shot) => shot.id === shotId))
  )
    return NextResponse.json({ error: "选择的镜头不属于当前项目。" }, { status: 400 });
  const shotsToRender = selectedIds
    ? project.shots.filter((shot) => selectedIds.has(shot.id))
    : project.shots;
  const provider =
    body.provider === "video-model" || body.provider === "comfyui"
      ? body.provider
      : comfyVideoConfigured()
        ? "comfyui"
        : "video-model";
  if (provider === "comfyui" && !comfyVideoConfigured())
    return NextResponse.json(
      { error: "请先在「模型与工具 → 视频渲染 → ComfyUI」配置并启用工作流。" },
      { status: 409 },
    );
  if (provider === "video-model" && !videoModelConfigured())
    return NextResponse.json(
      {
        error: "尚未分配视频模型，已为你跳转到模型厂商配置。",
        code: "MODEL_NOT_ASSIGNED",
        kind: "video",
      },
      { status: 409 },
    );
  const providerLabel =
    provider === "comfyui" ? "ComfyUI" : (getDirectVideoModelConfig()?.name ?? "视频模型");
  const job = createJob(id, "video_render", {
    provider,
    shotIds: requestedIds ? [...selectedIds!] : [],
    skipExisting: !requestedIds,
  });
  updateProject(id, { status: "generating" });
  setJobProgress(job.id, {
    status: "queued",
    stage: "queued",
    progress: 0,
    message: `准备使用 ${providerLabel} 渲染 ${shotsToRender.length} 个镜头`,
    provider: providerLabel,
  });
  wakePersistentTaskQueue();
  return NextResponse.json({ jobId: job.id, shotCount: shotsToRender.length }, { status: 202 });
}
