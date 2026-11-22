import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { createProjectWithCreativeJob, listProjects } from "@/lib/database";
import { enqueueCreativePipeline } from "@/lib/pipeline";
import { isTextProviderConfigured } from "@/lib/agents";
import { parseCreateProjectInput } from "@/lib/request-validation";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const view = new URL(request.url).searchParams.get("view");
  return NextResponse.json({ projects: listProjects(view === "trash") });
}

export async function POST(request: Request) {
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
  const body = (await request.json().catch(() => null)) as unknown;
  const parsed = parseCreateProjectInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { direction, title, genre, tone, visualStyle, aspectRatio, episodeCount, targetDuration } =
    parsed.data;
  const { project, jobId } = createProjectWithCreativeJob({
    title,
    direction,
    genre,
    tone,
    visualStyle,
    aspectRatio,
    episodeCount,
    targetDuration,
    generationMode: "ai",
  });
  enqueueCreativePipeline(project.id);
  return NextResponse.json({ projectId: project.id, jobId }, { status: 202 });
}
