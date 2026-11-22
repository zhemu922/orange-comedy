import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  deleteProjectPermanently,
  getProject,
  moveProjectToTrash,
  restoreProjectFromTrash,
  updateProject,
} from "@/lib/database";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(_request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const project = getProject(id);
  return project
    ? NextResponse.json(project)
    : NextResponse.json({ error: "项目不存在" }, { status: 404 });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    action?: unknown;
    storyBible?: unknown;
  } | null;
  if (body?.action === "trash") {
    try {
      if (!moveProjectToTrash(id))
        return NextResponse.json({ error: "项目不存在或已在回收站。" }, { status: 404 });
      return NextResponse.json({ ok: true, message: "项目已移入回收站，7 天内可恢复。" });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "无法移入回收站。" },
        { status: 409 },
      );
    }
  }
  if (body?.action === "restore") {
    if (!restoreProjectFromTrash(id))
      return NextResponse.json({ error: "回收站中找不到该项目。" }, { status: 404 });
    return NextResponse.json({ ok: true, message: "项目已恢复到项目列表。" });
  }
  if (body?.action === "delete-permanent") {
    try {
      if (!deleteProjectPermanently(id))
        return NextResponse.json({ error: "项目不存在或不在回收站中。" }, { status: 404 });
      return NextResponse.json({ ok: true, message: "项目及其本地生成素材已永久删除。" });
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "永久删除失败。" },
        { status: 409 },
      );
    }
  }
  if (!getProject(id)) return NextResponse.json({ error: "项目不存在" }, { status: 404 });
  if (body?.storyBible !== undefined) {
    const bible = body.storyBible;
    if (!bible || typeof bible !== "object" || Array.isArray(bible))
      return NextResponse.json({ error: "故事圣经格式错误" }, { status: 400 });
    const source = bible as Record<string, unknown>;
    const storyBible = {
      logline: typeof source.logline === "string" ? source.logline.trim().slice(0, 4000) : "",
      world: typeof source.world === "string" ? source.world.trim().slice(0, 8000) : "",
      seasonArc: typeof source.seasonArc === "string" ? source.seasonArc.trim().slice(0, 8000) : "",
      visualContract:
        typeof source.visualContract === "string"
          ? source.visualContract.trim().slice(0, 4000)
          : "",
      audience: typeof source.audience === "string" ? source.audience.trim().slice(0, 1000) : "",
    };
    updateProject(id, { storyBible });
    return NextResponse.json({ ok: true, message: "故事圣经已保存。" });
  }
  if (typeof body?.title !== "string" || !body.title.trim())
    return NextResponse.json({ error: "项目名称不能为空" }, { status: 400 });
  updateProject(id, { title: body.title.trim().slice(0, 80) });
  return NextResponse.json({ ok: true });
}
