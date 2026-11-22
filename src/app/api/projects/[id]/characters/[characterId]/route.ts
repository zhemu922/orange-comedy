import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { getProject, updateCharacter } from "@/lib/database";
import { callAgent } from "@/lib/agents";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import type { CharacterRecord } from "@/lib/types";

export const runtime = "nodejs";

const editableFields = [
  "name",
  "role",
  "age",
  "description",
  "personality",
  "motivation",
  "visualDescription",
  "turnaroundPrompt",
  "voice",
  "palette",
  "costume",
  "negativePrompt",
] as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id, characterId } = await context.params;
  const project = getProject(id);
  if (!project) return NextResponse.json({ error: "项目不存在。" }, { status: 404 });
  if (!project.characters.some((character) => character.id === characterId))
    return NextResponse.json({ error: "人物不存在。" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || !editableFields.some((field) => field in body))
    return NextResponse.json({ error: "没有可保存的人物修改。" }, { status: 400 });
  const patch: Partial<Pick<CharacterRecord, (typeof editableFields)[number]>> = {};
  for (const field of editableFields) {
    const value = body[field];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length > 5_000)
      return NextResponse.json({ error: "人物字段必须是 5000 字以内的文本。" }, { status: 400 });
    patch[field] = value.trim();
  }
  if (patch.name !== undefined && !patch.name)
    return NextResponse.json({ error: "人物名称不能为空。" }, { status: 400 });
  updateCharacter(characterId, patch);
  return NextResponse.json({
    ok: true,
    message: "人物设定已保存；旧图片会保留，重新生成后使用新设定。",
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; characterId: string }> },
) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id, characterId } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    instruction?: unknown;
    currentCharacter?: unknown;
  } | null;
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (body?.action !== "revise" || instruction.length < 4 || instruction.length > 4_000)
    return NextResponse.json({ error: "请写下具体调整要求（4–4000 字）。" }, { status: 400 });
  const project = getProject(id);
  const character = project?.characters.find((item) => item.id === characterId);
  if (!project || !character)
    return NextResponse.json({ error: "项目或人物不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return NextResponse.json({ error: "尚未配置文本模型。" }, { status: 409 });
  try {
    const skill = getCreativeSkill("character-design");
    const currentCharacter =
      body.currentCharacter &&
      typeof body.currentCharacter === "object" &&
      !Array.isArray(body.currentCharacter)
        ? (body.currentCharacter as Record<string, unknown>)
        : {};
    const revisionBase = Object.fromEntries(
      editableFields.map((field) => [
        field,
        typeof currentCharacter[field] === "string"
          ? String(currentCharacter[field]).slice(0, 5_000)
          : character[field],
      ]),
    );
    const result = await callAgent<{ character: Record<string, unknown>; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部人物修订：严格围绕用户要求调整当前人物，不要重写其他角色或故事设定。保持人物剧情职能、已确立事实和世界规则；跨镜头稳定的脸型、发型、体态、服装轮廓、主辅色、道具必须前后一致。只返回完整可编辑人物对象 JSON：{"character":{"name":"","role":"","age":"","description":"","personality":"","motivation":"","visualDescription":"","turnaroundPrompt":"","voice":"","palette":"","costume":"","negativePrompt":""},"notes":"修改说明"}。`,
      {
        instruction,
        currentCharacter: revisionBase,
        storyBible: project.storyBible,
        visualStyle: project.visualStyle,
        genre: project.genre,
      },
      model,
    );
    const candidate = Object.fromEntries(
      editableFields.map((field) => [
        field,
        typeof result.character?.[field] === "string"
          ? String(result.character[field]).trim().slice(0, 5_000)
          : revisionBase[field],
      ]),
    );
    if (typeof candidate.name !== "string" || !candidate.name)
      throw new Error("模型没有返回有效的人物修订稿。");
    return NextResponse.json({
      character: candidate,
      notes: result.notes ?? "已生成独立修改稿；确认采用后才会覆盖当前设定。",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "人物调整失败。" },
      { status: 502 },
    );
  }
}
