import "server-only";

import { callAgent } from "@/lib/agents";
import { shotEditableFields } from "@/lib/asset-edit-fields";
import { getProject, updateShot } from "@/lib/database";
import { getModelProfile } from "@/lib/model-settings";
import type { ShotPatchInput, ShotReviseInput } from "@/lib/request-validation";
import { resolveMatchedSkill } from "@/lib/skills";
import { MAX_STORYBOARD_SHOT_SECONDS, MIN_STORYBOARD_SHOT_SECONDS } from "@/lib/storyboard-timing";

function result(body: Record<string, unknown>, options: { status: number }) {
  return { body, status: options.status };
}

export function saveShotPatch(projectId: string, shotId: string, patch: ShotPatchInput) {
  const project = getProject(projectId);
  if (!project) return result({ error: "项目不存在。" }, { status: 404 });
  const shot = project.shots.find((item) => item.id === shotId);
  if (!shot) return result({ error: "镜头不存在。" }, { status: 404 });
  updateShot(shotId, patch);
  return result(
    {
      ok: true,
      message: "分镜已保存；已生成的视频/图片会保留，重新渲染后使用新提示词。",
    },
    { status: 200 },
  );
}

export async function reviseShot(projectId: string, shotId: string, input: ShotReviseInput) {
  const project = getProject(projectId);
  const shot = project?.shots.find((item) => item.id === shotId);
  if (!project || !shot) return result({ error: "项目或镜头不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return result({ error: "尚未配置文本模型。" }, { status: 409 });

  try {
    const skill = resolveMatchedSkill({
      stageId: "storyboard",
      purpose: "field-revision",
      field: input.instruction,
      episodeCount: project.episodeCount,
      text: input.instruction,
    });
    const episode = project.episodes.find((item) => item.id === shot.episodeId);
    const revisionBase = Object.fromEntries(
      shotEditableFields.map((field) => [
        field,
        field === "duration"
          ? typeof input.currentShot.duration === "number"
            ? input.currentShot.duration
            : shot.duration
          : typeof input.currentShot[field] === "string"
            ? input.currentShot[field]
            : shot[field],
      ]),
    );
    const agentResult = await callAgent<{ shot: Record<string, unknown>; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部镜头修订：只调整本镜头，除非用户明确要求，不要创造剧本没有的新事实，不要改变其他镜头。让画面内容可见、动作可执行、提示词可直接送入图像/视频模型；视频提示词描述单段连续动作。只输出完整镜头对象 JSON：{"shot":{"sceneTitle":"","description":"","action":"","composition":"","camera":"","dialogue":"","sound":"","imagePrompt":"","videoPrompt":"","duration":5},"notes":"修改说明"}。`,
      {
        instruction: input.instruction,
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
      shotEditableFields.map((field) => [
        field,
        field === "duration"
          ? Math.min(
              MAX_STORYBOARD_SHOT_SECONDS,
              Math.max(
                MIN_STORYBOARD_SHOT_SECONDS,
                Number(agentResult.shot?.[field]) || Number(revisionBase.duration) || shot.duration,
              ),
            )
          : typeof agentResult.shot?.[field] === "string"
            ? String(agentResult.shot[field]).trim().slice(0, 5_000)
            : revisionBase[field],
      ]),
    );
    if (
      typeof candidate.imagePrompt !== "string" ||
      !candidate.imagePrompt ||
      typeof candidate.videoPrompt !== "string" ||
      !candidate.videoPrompt
    ) {
      throw new Error("模型没有返回有效的镜头修订稿。");
    }
    return result(
      {
        shot: candidate,
        notes: agentResult.notes ?? "已生成独立修改稿；确认采用后才会覆盖当前分镜。",
      },
      { status: 200 },
    );
  } catch (error) {
    return result(
      { error: error instanceof Error ? error.message : "分镜调整失败。" },
      { status: 502 },
    );
  }
}
