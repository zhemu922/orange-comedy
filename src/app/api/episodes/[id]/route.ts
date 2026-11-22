import { authorizeApiRequest } from "@/lib/access-auth";
import { NextResponse } from "next/server";
import { db, getProject, updateEpisode } from "@/lib/database";
import { callAgent, normalizeScript } from "@/lib/agents";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import type { CreativeSkillId } from "@/lib/skill-catalog";
import type { EpisodeRecord } from "@/lib/types";

export const runtime = "nodejs";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const episode = db.prepare("SELECT id FROM episodes WHERE id = ?").get(id);
  if (!episode) return NextResponse.json({ error: "分集不存在" }, { status: 404 });
  const body = (await request.json().catch(() => null)) as {
    script?: unknown;
    title?: unknown;
    hook?: unknown;
    outline?: unknown;
    foreshadowing?: unknown;
    cliffhanger?: unknown;
  } | null;
  const patch: Partial<
    Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger" | "script">
  > = {};
  const fields = ["title", "hook", "outline", "foreshadowing", "cliffhanger", "script"] as const;
  for (const field of fields) {
    const value = body?.[field];
    if (value === undefined) continue;
    const max = field === "script" ? 100_000 : 8_000;
    if (typeof value !== "string" || value.length > max)
      return NextResponse.json(
        { error: `分集字段格式错误或超过 ${max} 字符限制` },
        { status: 400 },
      );
    patch[field] = value;
  }
  if (!Object.keys(patch).length)
    return NextResponse.json({ error: "请至少提供一个需要保存的分集字段" }, { status: 400 });
  updateEpisode(id, patch);
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResponse = authorizeApiRequest(request);
  if (authResponse) return authResponse;
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    action?: unknown;
    instruction?: unknown;
    currentScript?: unknown;
  } | null;
  const instruction = typeof body?.instruction === "string" ? body.instruction.trim() : "";
  if (body?.action !== "revise" || instruction.length < 4 || instruction.length > 4_000) {
    return NextResponse.json({ error: "请写下具体调整要求（4–4000 字）。" }, { status: 400 });
  }
  const row = db.prepare("SELECT project_id FROM episodes WHERE id = ?").get(id) as
    | { project_id: string }
    | undefined;
  const project = row ? getProject(row.project_id) : null;
  const episode = project?.episodes.find((item) => item.id === id);
  if (!project || !episode)
    return NextResponse.json({ error: "项目或分集不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return NextResponse.json({ error: "尚未配置文本模型。" }, { status: 409 });
  try {
    const skill = getCreativeSkill("screenwriting" as CreativeSkillId);
    const currentScript =
      typeof body.currentScript === "string"
        ? body.currentScript.slice(0, 100_000)
        : episode.script;
    const result = await callAgent<{ script: string; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部修订工作规则：只修改用户指出的剧本问题；未被要求改动的场次、人物事实、因果关系和原有有效对白应尽量保留。若用户要求会破坏已确立的故事事实，在 notes 指出冲突并给兼容改法；不得虚构未提供的前情。修订后仍必须保持短视频时间轴格式：每段使用“【起始秒–结束秒】”，从 0 秒开始，前后段首尾相接，最后结束在本集 ${project.targetDuration} 秒；每段写具体画面 / 动作、对白 / 旁白、声音 / 字幕，不能退回文学化场景稿。输出完整修订后剧本 JSON：{"script":"完整时间轴剧本","notes":"改动说明"}。`,
      {
        instruction,
        currentScript,
        episode: {
          number: episode.number,
          title: episode.title,
          hook: episode.hook,
          outline: episode.outline,
          cliffhanger: episode.cliffhanger,
        },
        storyBible: project.storyBible,
        characters: project.characters.map(({ name, role, motivation, visualDescription }) => ({
          name,
          role,
          motivation,
          visualDescription,
        })),
        project: {
          direction: project.direction,
          genre: project.genre,
          tone: project.tone,
          targetDuration: project.targetDuration,
        },
      },
      model,
    );
    if (typeof result.script !== "string" || result.script.trim().length < 40)
      throw new Error("模型没有返回有效的完整剧本修订稿。");
    const script = normalizeScript(result.script, project.targetDuration);
    return NextResponse.json({
      script,
      notes:
        typeof result.notes === "string"
          ? result.notes
          : "已生成独立修改稿；确认采用后才会覆盖当前剧本。",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "剧本调整失败。" },
      { status: 502 },
    );
  }
}
