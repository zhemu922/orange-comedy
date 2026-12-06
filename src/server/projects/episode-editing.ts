import "server-only";

import { callAgent, normalizeScript } from "@/lib/agents";
import { db, getProject, updateEpisode } from "@/lib/database";
import { getModelProfile } from "@/lib/model-settings";
import type { EpisodePatchInput, EpisodeReviseInput } from "@/lib/request-validation";
import { resolveMatchedSkill } from "@/lib/skills";

function result(body: Record<string, unknown>, options: { status: number }) {
  return { body, status: options.status };
}

function episodeProjectId(episodeId: string): string | null {
  const row = db.prepare("SELECT project_id FROM episodes WHERE id = ?").get(episodeId) as
    | { project_id: string }
    | undefined;
  return row?.project_id ?? null;
}

export function saveEpisodePatch(episodeId: string, patch: EpisodePatchInput) {
  if (!episodeProjectId(episodeId)) return result({ error: "分集不存在" }, { status: 404 });
  updateEpisode(episodeId, patch);
  return result({ ok: true }, { status: 200 });
}

export async function reviseEpisodeScript(episodeId: string, input: EpisodeReviseInput) {
  const projectId = episodeProjectId(episodeId);
  const project = projectId ? getProject(projectId) : null;
  const episode = project?.episodes.find((item) => item.id === episodeId);
  if (!project || !episode) return result({ error: "项目或分集不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return result({ error: "尚未配置文本模型。" }, { status: 409 });

  try {
    const skill = resolveMatchedSkill({
      stageId: "screenwriting",
      purpose: "field-revision",
      field: "script",
      episodeCount: project.episodeCount,
      text: input.instruction,
    });
    const currentScript = input.currentScript ?? episode.script;
    const agentResult = await callAgent<{ script: string; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部修订工作规则：只修改用户指出的剧本问题；未被要求改动的场次、人物事实、因果关系和原有有效对白应尽量保留。若用户要求会破坏已确立的故事事实，在 notes 指出冲突并给兼容改法；不得虚构未提供的前情。修订后仍必须保持短视频时间轴格式：每段使用“【起始秒–结束秒】”，从 0 秒开始，前后段首尾相接，最后结束在本集 ${project.targetDuration} 秒；每段写具体画面 / 动作、对白 / 旁白、声音 / 字幕，不能退回文学化场景稿。输出完整修订后剧本 JSON：{"script":"完整时间轴剧本","notes":"改动说明"}。`,
      {
        instruction: input.instruction,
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
    if (typeof agentResult.script !== "string" || agentResult.script.trim().length < 40)
      throw new Error("模型没有返回有效的完整剧本修订稿。");
    const script = normalizeScript(agentResult.script, project.targetDuration);
    return result(
      {
        script,
        notes:
          typeof agentResult.notes === "string"
            ? agentResult.notes
            : "已生成独立修改稿；确认采用后才会覆盖当前剧本。",
      },
      { status: 200 },
    );
  } catch (error) {
    return result(
      { error: error instanceof Error ? error.message : "剧本调整失败。" },
      { status: 502 },
    );
  }
}
