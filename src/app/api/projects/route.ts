import { NextResponse } from "next/server";
import { createProject, listProjects } from "@/lib/database";
import { enqueueCreativePipeline } from "@/lib/pipeline";
import { isTextProviderConfigured } from "@/lib/agents";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const view = new URL(request.url).searchParams.get("view");
  return NextResponse.json({ projects: listProjects(view === "trash") });
}

export async function POST(request: Request) {
  if (!isTextProviderConfigured()) return NextResponse.json({ error: "尚未分配文本模型，已为你跳转到模型厂商配置。", code: "MODEL_NOT_ASSIGNED", kind: "text" }, { status: 409 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const direction = typeof body?.direction === "string" ? body.direction.trim() : "";
  if (direction.length < 8 || direction.length > 2_000) return NextResponse.json({ error: "方向请填写 8–2000 个字符。" }, { status: 400 });
  const requestedEpisodeCount = Number(body?.episodeCount);
  if (body?.episodeCount !== undefined && (!Number.isInteger(requestedEpisodeCount) || requestedEpisodeCount < 1 || requestedEpisodeCount > 100)) {
    return NextResponse.json({ error: "集数请填写 1–100 的整数。" }, { status: 400 });
  }
  const episodeCount = Math.min(100, Math.max(1, requestedEpisodeCount || 3));
  const targetDuration = Math.min(3_600, Math.max(15, Number(body?.targetDuration) || 60));
  const project = createProject({
    title: typeof body?.title === "string" && body.title.trim() ? body.title.trim().slice(0, 80) : direction.slice(0, 32),
    direction,
    genre: typeof body?.genre === "string" ? body.genre.slice(0, 60) : "都市悬疑",
    tone: typeof body?.tone === "string" ? body.tone.slice(0, 80) : "快节奏、反转、情绪饱满",
    visualStyle: typeof body?.visualStyle === "string" ? body.visualStyle.slice(0, 200) : "电影感写实漫画，冷青与暖琥珀，竖屏构图",
    aspectRatio: body?.aspectRatio === "16:9" ? "16:9" : "9:16",
    episodeCount, targetDuration, generationMode: "ai",
  });
  const jobId = enqueueCreativePipeline(project.id);
  return NextResponse.json({ projectId: project.id, jobId }, { status: 202 });
}
