import "server-only";

import { callAgent } from "@/lib/agents";
import { characterEditableFields } from "@/lib/asset-edit-fields";
import { getProject, updateCharacter } from "@/lib/database";
import { getModelProfile } from "@/lib/model-settings";
import type { CharacterPatchInput, CharacterReviseInput } from "@/lib/request-validation";
import { resolveMatchedSkill } from "@/lib/skills";

function result(body: Record<string, unknown>, options: { status: number }) {
  return { body, status: options.status };
}

export function saveCharacterPatch(
  projectId: string,
  characterId: string,
  patch: CharacterPatchInput,
) {
  const project = getProject(projectId);
  if (!project) return result({ error: "项目不存在。" }, { status: 404 });
  if (!project.characters.some((character) => character.id === characterId))
    return result({ error: "人物不存在。" }, { status: 404 });
  updateCharacter(characterId, patch);
  return result(
    {
      ok: true,
      message: "人物设定已保存；旧图片会保留，重新生成后使用新设定。",
    },
    { status: 200 },
  );
}

export async function reviseCharacter(
  projectId: string,
  characterId: string,
  input: CharacterReviseInput,
) {
  const project = getProject(projectId);
  const character = project?.characters.find((item) => item.id === characterId);
  if (!project || !character) return result({ error: "项目或人物不存在。" }, { status: 404 });
  const model = getModelProfile("text");
  if (!model) return result({ error: "尚未配置文本模型。" }, { status: 409 });

  try {
    const skill = resolveMatchedSkill({
      stageId: "character-design",
      purpose: "field-revision",
      field: "character",
      episodeCount: project.episodeCount,
      text: input.instruction,
    });
    const revisionBase = Object.fromEntries(
      characterEditableFields.map((field) => [
        field,
        typeof input.currentCharacter[field] === "string"
          ? input.currentCharacter[field]
          : character[field],
      ]),
    );
    const agentResult = await callAgent<{ character: Record<string, unknown>; notes?: string }>(
      skill.agent,
      `${skill.instructions}\n\n局部人物修订：严格围绕用户要求调整当前人物，不要重写其他角色或故事设定。保持人物剧情职能、已确立事实和世界规则；跨镜头稳定的脸型、发型、体态、服装轮廓、主辅色、道具必须前后一致。只返回完整可编辑人物对象 JSON：{"character":{"name":"","role":"","age":"","description":"","personality":"","motivation":"","visualDescription":"","turnaroundPrompt":"","voice":"","palette":"","costume":"","negativePrompt":""},"notes":"修改说明"}。`,
      {
        instruction: input.instruction,
        currentCharacter: revisionBase,
        storyBible: project.storyBible,
        visualStyle: project.visualStyle,
        genre: project.genre,
      },
      model,
    );
    const candidate = Object.fromEntries(
      characterEditableFields.map((field) => [
        field,
        typeof agentResult.character?.[field] === "string"
          ? String(agentResult.character[field]).trim().slice(0, 5_000)
          : revisionBase[field],
      ]),
    );
    if (typeof candidate.name !== "string" || !candidate.name)
      throw new Error("模型没有返回有效的人物修订稿。");
    return result(
      {
        character: candidate,
        notes: agentResult.notes ?? "已生成独立修改稿；确认采用后才会覆盖当前设定。",
      },
      { status: 200 },
    );
  } catch (error) {
    return result(
      { error: error instanceof Error ? error.message : "人物调整失败。" },
      { status: 502 },
    );
  }
}
