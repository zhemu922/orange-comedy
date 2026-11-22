import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject, updateShot } from "@/lib/database";
import { callAgent } from "@/lib/agents";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import type { ShotRecord } from "@/lib/types";

export const runtime = "nodejs";

const editableFields = [
  "sceneTitle",
  "description",
  "action",
  "composition",
  "camera",
  "dialogue",
  "sound",
  "imagePrompt",
  "videoPrompt",
  "duration",
] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; shotId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id, shotId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在。" }, { status: 404 });
  const shot = project.shots.find((item) => item.id === shotId);
  if (!shot) return NextResponse.json({ error: "镜头不存在。" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || !editableFields.some((field) => field in body))
    return NextResponse.json({ error: "没有可保存的分镜修改。" }, { status: 400 });
  const patch: Partial<Pick<ShotRecord, (typeof editableFields)[number]>> = {};
  for (const field of editableFields) {
    const value = body[field];
    if (value === undefined) continue;
    if (field === "duration") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 2 || value > 15)
        return NextResponse.json({ error: "镜头时长需在 2–15 秒之间。" }, { status: 400 });
      patch.duration = Math.round(value);
    } else {
      if (typeof value !== "string" || value.length > 5_000)
        return NextResponse.json({ error: "分镜字段必须是 5000 字以内的文本。" }, { status: 400 });
      patch[field] = value.trim();
    }
  }
  updateShot(shotId, patch);
  return NextResponse.json({
    ok: true,
    message: "分镜已保存；已生成的视频/图片会保留，重新渲染后使用新提示词。",
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; shotId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id, shotId } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    instruction?: unknown;
    currentShot?: unknown;
  } | null;
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (body?.action !== "revise" || instruction.length < 4 || instruction.length > 4_000)
    return NextResponse.json({ error: "请写下具体调整要求（4–4000 字）。" }, { status: 400 });
  const project = getProject(id);
  const shot = project?.shots.find((item) => item.id === shotId);
  if (!project || !shot) return NextResponse.json({ error: "项目或镜头不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return NextResponse.json({ error: "尚未配置文本模型。" }, { status: 409 });
  try {
    const skill = getCreativeSkill("storyboard");
    const episode = project.episodes.find((item) => item.id === shot.episodeId);
    const currentShot =
      body.currentShot && typeof body.currentShot === "object" && !Array.isArray(body.currentShot)
        ? (body.currentShot as Record<string, unknown>)
        : {};
    const revisionBase = Object.fromEntries(
      editableFields.map((field) => [
        field,
        field === "duration"
          ? typeof currentShot.duration === "number" && Number.isFinite(currentShot.duration)
            ? Math.min(15, Math.max(2, currentShot.duration))
            : shot.duration
          : typeof currentShot[field] === "string"
            ? String(currentShot[field]).slice(0, 5_000)
            : shot[field],
      ]),
    );
    const result = await callAgent<{ shot: Record<string, unknown>; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部镜头修订：只调整本镜头，除非用户明确要求，不要创造剧本没有的新事实，不要改变其他镜头。让画面内容可见、动作可执行、提示词可直接送入图像/视频模型；视频提示词描述单段连续动作。只输出完整镜头对象 JSON：{"shot":{"sceneTitle":"","description":"","action":"","composition":"","camera":"","dialogue":"","sound":"","imagePrompt":"","videoPrompt":"","duration":5},"notes":"修改说明"}。`,
      {
        instruction,
        currentShot: revisionBase,
        episode: episode
          ? { number: episode.number, title: episode.title, script: episode.script }
          : null,
        storyBible: project.storyBible,
        characters: project.characters.map(({ name, visualDescription, costume, palette }) => ({
          name,
          visualDescription,
          costume,
          palette,
        })),
        visualStyle: project.visualStyle,
      },
      model,
    );
    const candidate = Object.fromEntries(
      editableFields.map((field) => [
        field,
        field === "duration"
          ? Math.min(
              15,
              Math.max(
                2,
                Number(result.shot?.[field]) || Number(revisionBase.duration) || shot.duration,
              ),
            )
          : typeof result.shot?.[field] === "string"
            ? String(result.shot[field]).trim().slice(0, 5_000)
            : revisionBase[field],
      ]),
    );
    if (
      typeof candidate.imagePrompt !== "string" ||
      !candidate.imagePrompt ||
      typeof candidate.videoPrompt !== "string" ||
      !candidate.videoPrompt
    )
      throw new Error("模型没有返回有效的镜头修订稿。");
    return NextResponse.json({
      shot: candidate,
      notes: result.notes ?? "已生成独立修改稿；确认采用后才会覆盖当前分镜。",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "分镜调整失败。" },
      { status: 502 },
    );
  }
}
