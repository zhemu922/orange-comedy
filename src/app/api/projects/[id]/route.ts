import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import {
  deleteProjectPermanently,
  getProject,
  moveProjectToTrash,
  restoreProjectFromTrash,
  updateProject,
} from "@/lib/database";
import { parseProjectPatchInput } from "@/lib/request-validation";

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
  const parsed = parseProjectPatchInput(await request.json().catch(() => null));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const body = parsed.data;

  if (body.kind === "trash") {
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
  if (body.kind === "restore") {
    if (!restoreProjectFromTrash(id))
      return NextResponse.json({ error: "回收站中找不到该项目。" }, { status: 404 });
    return NextResponse.json({ ok: true, message: "项目已恢复到项目列表。" });
  }
  if (body.kind === "delete-permanent") {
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
  if (body.kind === "storyBible") {
    updateProject(id, { storyBible: body.storyBible });
    return NextResponse.json({ ok: true, message: "故事圣经已保存。" });
  }
  updateProject(id, { title: body.title });
  return NextResponse.json({ ok: true });
}
