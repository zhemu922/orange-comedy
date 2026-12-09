import {
  characterEditableFields,
  episodeEditableFields,
  fieldRevisionMaxLength,
  isAssetKind,
  isEditableAssetField,
  shotEditableFields,
  type AssetKind,
} from "./asset-edit-fields";
import { creativeSkills, type CreativeSkillId } from "./skill-catalog";
import type { CharacterRecord, EpisodeRecord, ShotRecord } from "./types";
import { MAX_STORYBOARD_SHOT_SECONDS, MIN_STORYBOARD_SHOT_SECONDS } from "./storyboard-timing";
export type CreateProjectInput = {
  title: string;
  direction: string;
  genre: string;
  tone: string;
  visualStyle: string;
  aspectRatio: "9:16" | "16:9";
  episodeCount: number;
  targetDuration: number;
};

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; error: string };

export type CreativeSessionInput = {
  id: string;
  conversationType: "creation" | "project";
  projectId: string | null;
  presetId: string | null;
  currentDraft: Record<string, unknown> | null;
  greeting: { role: "assistant"; text: string; metadata: Record<string, unknown> | null } | null;
  messages: Array<{
    role: "user" | "assistant";
    text: string;
    metadata: Record<string, unknown> | null;
  }>;
};

export type ProjectCreativeChatInput = {
  sessionId: string | null;
  message: string;
  target: string;
  retry: boolean;
};

export type CreativeSessionMessageInput = {
  role: "user" | "assistant";
  text: string;
  metadata: Record<string, unknown> | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export type VideoRenderInput = {
  provider?: "comfyui" | "video-model";
  shotIds?: string[];
  episodeId?: string;
  skipExisting?: boolean;
  assembleOnly?: boolean;
};

export function parseVideoRenderInput(value: unknown): ValidationResult<VideoRenderInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (
    value.provider !== undefined &&
    value.provider !== "comfyui" &&
    value.provider !== "video-model"
  )
    return { ok: false, error: "视频引擎无效。" };
  if (
    value.episodeId !== undefined &&
    (typeof value.episodeId !== "string" || !UUID_PATTERN.test(value.episodeId))
  )
    return { ok: false, error: "分集编号无效。" };
  if (
    value.shotIds !== undefined &&
    (!Array.isArray(value.shotIds) ||
      !value.shotIds.length ||
      value.shotIds.length > 2000 ||
      value.shotIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id)) ||
      new Set(value.shotIds).size !== value.shotIds.length)
  )
    return { ok: false, error: "镜头选择无效，不能包含空列表、重复项或无效编号。" };
  for (const key of ["skipExisting", "assembleOnly"])
    if (value[key] !== undefined && typeof value[key] !== "boolean")
      return { ok: false, error: "视频任务选项必须是布尔值。" };
  return {
    ok: true,
    data: {
      provider: value.provider as VideoRenderInput["provider"],
      episodeId: value.episodeId as string | undefined,
      shotIds: value.shotIds as string[] | undefined,
      skipExisting: value.skipExisting as boolean | undefined,
      assembleOnly: value.assembleOnly as boolean | undefined,
    },
  };
}

export function parseCreativeGenerationInput(
  value: unknown,
): ValidationResult<{ resumeJobId?: string }> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.resumeJobId === undefined) return { ok: true, data: {} };
  if (typeof value.resumeJobId !== "string" || !UUID_PATTERN.test(value.resumeJobId))
    return { ok: false, error: "续跑任务编号无效。" };
  return { ok: true, data: { resumeJobId: value.resumeJobId } };
}

export function parseCreativeSessionInput(value: unknown): ValidationResult<CreativeSessionInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.id !== "string" || !UUID_PATTERN.test(value.id))
    return { ok: false, error: "创作会话编号无效。" };
  const conversationType = value.conversationType === "project" ? "project" : "creation";
  const projectId =
    value.projectId === undefined || value.projectId === null ? null : value.projectId;
  if (projectId !== null && (typeof projectId !== "string" || !UUID_PATTERN.test(projectId)))
    return { ok: false, error: "关联项目编号无效。" };
  if ((conversationType === "project") !== Boolean(projectId))
    return { ok: false, error: "项目会话必须关联一个项目，新建创作会话不能关联项目。" };

  const greetingValue = isRecord(value.greeting) ? value.greeting : null;
  let greeting: CreativeSessionInput["greeting"] = null;
  if (greetingValue) {
    const text = typeof greetingValue.text === "string" ? greetingValue.text.trim() : "";
    if (!text || text.length > 4_000)
      return { ok: false, error: "创作会话需要一条不超过 4000 字的开场消息。" };
    const metadata = isRecord(greetingValue.metadata) ? { ...greetingValue.metadata } : {};
    if (Array.isArray(greetingValue.quickReplies)) {
      metadata.quickReplies = greetingValue.quickReplies
        .filter((item): item is string => typeof item === "string")
        .slice(0, 8)
        .map((item) => item.slice(0, 120));
    }
    greeting = {
      role: "assistant",
      text,
      metadata: Object.keys(metadata).length ? metadata : null,
    };
  }

  const messagesValue = Array.isArray(value.messages) ? value.messages : [];
  if (messagesValue.length > 200) return { ok: false, error: "单个会话最多导入 200 条历史消息。" };
  const messages: CreativeSessionInput["messages"] = [];
  for (const item of messagesValue) {
    if (!isRecord(item) || (item.role !== "user" && item.role !== "assistant"))
      return { ok: false, error: "会话历史消息格式无效。" };
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (!text || text.length > 20_000)
      return { ok: false, error: "会话消息不能为空或超过 20000 字。" };
    messages.push({
      role: item.role,
      text,
      metadata: isRecord(item.metadata) ? item.metadata : null,
    });
  }
  if (!greeting && !messages.length)
    return { ok: false, error: "创作会话需要开场消息或有效历史记录。" };

  return {
    ok: true,
    data: {
      id: value.id,
      conversationType,
      projectId: typeof projectId === "string" ? projectId : null,
      presetId: typeof value.presetId === "string" ? value.presetId.trim().slice(0, 80) : null,
      currentDraft: isRecord(value.currentDraft) ? value.currentDraft : null,
      greeting,
      messages,
    },
  };
}

export function parseProjectCreativeChatInput(
  value: unknown,
): ValidationResult<ProjectCreativeChatInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const message = typeof value.message === "string" ? value.message.trim() : "";
  if (message.length < 2 || message.length > 4_000)
    return { ok: false, error: "请填写 2–4000 个字符的创作内容。" };
  const sessionId =
    value.sessionId === undefined || value.sessionId === null ? null : value.sessionId;
  if (sessionId !== null && (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)))
    return { ok: false, error: "创作会话编号无效。" };
  return {
    ok: true,
    data: {
      sessionId: typeof sessionId === "string" ? sessionId : null,
      message,
      target: typeof value.target === "string" ? value.target.trim().slice(0, 120) : "项目整体",
      retry: value.retry === true,
    },
  };
}

export function parseCreativeSessionMessageInput(
  value: unknown,
): ValidationResult<CreativeSessionMessageInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.role !== "user" && value.role !== "assistant")
    return { ok: false, error: "消息角色无效。" };
  const message = typeof value.text === "string" ? value.text.trim() : "";
  if (!message || message.length > 20_000)
    return { ok: false, error: "消息不能为空或超过 20000 字。" };
  return {
    ok: true,
    data: {
      role: value.role,
      text: message,
      metadata: isRecord(value.metadata) ? value.metadata : null,
    },
  };
}

function text(value: unknown, fallback: string, maxLength: number): string {
  return (typeof value === "string" && value.trim() ? value.trim() : fallback).slice(0, maxLength);
}

export function parseCreateProjectInput(value: unknown): ValidationResult<CreateProjectInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const direction = typeof value.direction === "string" ? value.direction.trim() : "";
  if (direction.length < 8 || direction.length > 2_000)
    return { ok: false, error: "方向请填写 8–2000 个字符。" };

  const episodeCount = value.episodeCount === undefined ? 3 : Number(value.episodeCount);
  if (!Number.isInteger(episodeCount) || episodeCount < 1 || episodeCount > 100) {
    return { ok: false, error: "集数请填写 1–100 的整数。" };
  }

  const targetDuration = value.targetDuration === undefined ? 60 : Number(value.targetDuration);
  if (!Number.isFinite(targetDuration) || targetDuration < 15 || targetDuration > 60) {
    return { ok: false, error: "单集时长请填写 15–60 秒。" };
  }

  return {
    ok: true,
    data: {
      direction,
      title: text(value.title, direction.slice(0, 32), 80),
      genre: text(value.genre, "都市悬疑", 60),
      tone: text(value.tone, "快节奏、反转、情绪饱满", 80),
      visualStyle: text(value.visualStyle, "电影感写实漫画，冷青与暖琥珀，竖屏构图", 200),
      aspectRatio: value.aspectRatio === "16:9" ? "16:9" : "9:16",
      episodeCount,
      targetDuration: Math.round(targetDuration),
    },
  };
}

export type CreationConversationInput = {
  sessionId: string | null;
  message: string;
  history: unknown[];
  currentDraft: Record<string, unknown> | null;
  retry: boolean;
};
export function parseCreationConversationInput(
  value: unknown,
): ValidationResult<CreationConversationInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const message = typeof value.message === "string" ? value.message.trim() : "";
  if (message.length < 2 || message.length > 4000)
    return { ok: false, error: "请填写 2–4000 个字符的创作内容。" };
  const sessionId = value.sessionId ?? null;
  if (sessionId !== null && (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)))
    return { ok: false, error: "创作会话编号无效。" };
  if (value.history !== undefined && (!Array.isArray(value.history) || value.history.length > 200))
    return { ok: false, error: "会话历史必须为不超过 200 条的数组。" };
  if (
    value.currentDraft !== undefined &&
    value.currentDraft !== null &&
    !isRecord(value.currentDraft)
  )
    return { ok: false, error: "创作草稿格式无效。" };
  return {
    ok: true,
    data: {
      sessionId,
      message,
      history: Array.isArray(value.history) ? value.history : [],
      currentDraft: isRecord(value.currentDraft) ? value.currentDraft : null,
      retry: value.retry === true,
    },
  };
}

export type FieldRevisionInput = {
  kind: AssetKind;
  field: string;
  assetId: string;
  instruction: string;
  currentValue: string;
  retry: boolean;
  vendorId?: string;
  modelId?: string;
};
export function parseFieldRevisionInput(value: unknown): ValidationResult<FieldRevisionInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const kind = isAssetKind(value.kind) ? value.kind : null;
  const field = typeof value.field === "string" ? value.field : "";
  if (!kind || !isEditableAssetField(kind, field))
    return { ok: false, error: "请选择一个可调整的内容字段。" };
  const assetId = typeof value.assetId === "string" ? value.assetId : "";
  if (!UUID_PATTERN.test(assetId)) return { ok: false, error: "内容编号无效。" };
  const instruction = typeof value.instruction === "string" ? value.instruction.trim() : "";
  if (instruction.length < 4 || instruction.length > 4000)
    return { ok: false, error: "请写下具体调整要求（4–4000 字）。" };
  const currentValue = typeof value.currentValue === "string" ? value.currentValue : "";
  const max = fieldRevisionMaxLength(kind, field);
  if (currentValue.length > max) return { ok: false, error: `当前内容超过 ${max} 字符限制。` };
  const vendorId =
    typeof value.vendorId === "string" && value.vendorId.trim() ? value.vendorId.trim() : undefined;
  const modelId =
    typeof value.modelId === "string" && value.modelId.trim()
      ? value.modelId.trim().slice(0, 200)
      : undefined;
  if ((vendorId && !modelId) || (!vendorId && modelId)) {
    return { ok: false, error: "指定调整模型时需同时提供厂商与模型编号。" };
  }
  if (vendorId && vendorId.length > 200) return { ok: false, error: "厂商编号无效。" };
  return {
    ok: true,
    data: {
      kind,
      field,
      assetId,
      instruction,
      currentValue,
      retry: value.retry === true,
      ...(vendorId && modelId ? { vendorId, modelId } : {}),
    },
  };
}

export type ShotPatchInput = Partial<Pick<ShotRecord, (typeof shotEditableFields)[number]>>;
export type CharacterPatchInput = Partial<
  Pick<CharacterRecord, (typeof characterEditableFields)[number]>
>;

export type ShotReviseInput = {
  instruction: string;
  currentShot: Partial<Record<(typeof shotEditableFields)[number], string | number>>;
};

export type CharacterReviseInput = {
  instruction: string;
  currentCharacter: Partial<Record<(typeof characterEditableFields)[number], string>>;
};

export type EpisodePatchInput = Partial<
  Pick<EpisodeRecord, (typeof episodeEditableFields)[number]>
>;

export type EpisodeReviseInput = {
  instruction: string;
  currentScript?: string;
};

function parseInstruction(value: unknown): ValidationResult<string> {
  const instruction = typeof value === "string" ? value.trim() : "";
  if (instruction.length < 4 || instruction.length > 4000)
    return { ok: false, error: "请写下具体调整要求（4–4000 字）。" };
  return { ok: true, data: instruction };
}

export function parseShotPatchInput(value: unknown): ValidationResult<ShotPatchInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (!shotEditableFields.some((field) => field in value))
    return { ok: false, error: "没有可保存的分镜修改。" };
  const patch: ShotPatchInput = {};
  for (const field of shotEditableFields) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    if (field === "duration") {
      if (
        typeof fieldValue !== "number" ||
        !Number.isFinite(fieldValue) ||
        fieldValue < MIN_STORYBOARD_SHOT_SECONDS ||
        fieldValue > MAX_STORYBOARD_SHOT_SECONDS
      ) {
        return {
          ok: false,
          error: `镜头时长需在 ${MIN_STORYBOARD_SHOT_SECONDS}–${MAX_STORYBOARD_SHOT_SECONDS} 秒之间。`,
        };
      }
      patch.duration = Math.round(fieldValue);
      continue;
    }
    if (typeof fieldValue !== "string" || fieldValue.length > 5_000)
      return { ok: false, error: "分镜字段必须是 5000 字以内的文本。" };
    Object.assign(patch, { [field]: fieldValue.trim() });
  }
  return { ok: true, data: patch };
}

export function parseShotReviseInput(value: unknown): ValidationResult<ShotReviseInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.action !== "revise") return { ok: false, error: "请写下具体调整要求（4–4000 字）。" };
  const instruction = parseInstruction(value.instruction);
  if (!instruction.ok) return instruction;
  const currentShotSource = isRecord(value.currentShot) ? value.currentShot : {};
  const currentShot: ShotReviseInput["currentShot"] = {};
  for (const field of shotEditableFields) {
    const fieldValue = currentShotSource[field];
    if (field === "duration") {
      if (typeof fieldValue === "number" && Number.isFinite(fieldValue)) {
        currentShot.duration = Math.min(
          MAX_STORYBOARD_SHOT_SECONDS,
          Math.max(MIN_STORYBOARD_SHOT_SECONDS, fieldValue),
        );
      }
      continue;
    }
    if (typeof fieldValue === "string") currentShot[field] = fieldValue.slice(0, 5_000);
  }
  return { ok: true, data: { instruction: instruction.data, currentShot } };
}

export function parseCharacterPatchInput(value: unknown): ValidationResult<CharacterPatchInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (!characterEditableFields.some((field) => field in value))
    return { ok: false, error: "没有可保存的人物修改。" };
  const patch: CharacterPatchInput = {};
  for (const field of characterEditableFields) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    if (typeof fieldValue !== "string" || fieldValue.length > 5_000)
      return { ok: false, error: "人物字段必须是 5000 字以内的文本。" };
    patch[field] = fieldValue.trim();
  }
  if (patch.name !== undefined && !patch.name) return { ok: false, error: "人物名称不能为空。" };
  return { ok: true, data: patch };
}

export function parseCharacterReviseInput(value: unknown): ValidationResult<CharacterReviseInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.action !== "revise") return { ok: false, error: "请写下具体调整要求（4–4000 字）。" };
  const instruction = parseInstruction(value.instruction);
  if (!instruction.ok) return instruction;
  const currentCharacterSource = isRecord(value.currentCharacter) ? value.currentCharacter : {};
  const currentCharacter: CharacterReviseInput["currentCharacter"] = {};
  for (const field of characterEditableFields) {
    const fieldValue = currentCharacterSource[field];
    if (typeof fieldValue === "string") currentCharacter[field] = fieldValue.slice(0, 5_000);
  }
  return { ok: true, data: { instruction: instruction.data, currentCharacter } };
}

export function parseEpisodePatchInput(value: unknown): ValidationResult<EpisodePatchInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (!episodeEditableFields.some((field) => field in value))
    return { ok: false, error: "请至少提供一个需要保存的分集字段" };
  const patch: EpisodePatchInput = {};
  for (const field of episodeEditableFields) {
    const fieldValue = value[field];
    if (fieldValue === undefined) continue;
    const max = fieldRevisionMaxLength("episode", field);
    if (typeof fieldValue !== "string" || fieldValue.length > max)
      return { ok: false, error: `分集字段格式错误或超过 ${max} 字符限制` };
    Object.assign(patch, { [field]: fieldValue });
  }
  return { ok: true, data: patch };
}

export function parseEpisodeReviseInput(value: unknown): ValidationResult<EpisodeReviseInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.action !== "revise") return { ok: false, error: "请写下具体调整要求（4–4000 字）。" };
  const instruction = parseInstruction(value.instruction);
  if (!instruction.ok) return instruction;
  const currentScript =
    typeof value.currentScript === "string" ? value.currentScript.slice(0, 100_000) : undefined;
  return { ok: true, data: { instruction: instruction.data, currentScript } };
}

export type ProjectStoryBibleInput = {
  logline: string;
  world: string;
  seasonArc: string;
  visualContract: string;
  audience: string;
};

export type ProjectPatchInput =
  | { kind: "trash" }
  | { kind: "restore" }
  | { kind: "delete-permanent" }
  | { kind: "storyBible"; storyBible: ProjectStoryBibleInput }
  | { kind: "title"; title: string };

function parseBoundedString(value: unknown, name: string, max: number): ValidationResult<string> {
  if (typeof value !== "string") return { ok: false, error: `${name}不能为空。` };
  const result = value.trim();
  if (!result || result.length > max)
    return { ok: false, error: `${name}长度需为 1–${max} 个字符。` };
  return { ok: true, data: result };
}

function parseOptionalStoryBibleField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseProjectPatchInput(value: unknown): ValidationResult<ProjectPatchInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (value.action === "trash") return { ok: true, data: { kind: "trash" } };
  if (value.action === "restore") return { ok: true, data: { kind: "restore" } };
  if (value.action === "delete-permanent") return { ok: true, data: { kind: "delete-permanent" } };
  if (value.storyBible !== undefined) {
    if (!isRecord(value.storyBible)) return { ok: false, error: "故事圣经格式错误" };
    return {
      ok: true,
      data: {
        kind: "storyBible",
        storyBible: {
          logline: parseOptionalStoryBibleField(value.storyBible.logline, 4000),
          world: parseOptionalStoryBibleField(value.storyBible.world, 8000),
          seasonArc: parseOptionalStoryBibleField(value.storyBible.seasonArc, 8000),
          visualContract: parseOptionalStoryBibleField(value.storyBible.visualContract, 4000),
          audience: parseOptionalStoryBibleField(value.storyBible.audience, 1000),
        },
      },
    };
  }
  if (typeof value.title !== "string" || !value.title.trim())
    return { ok: false, error: "项目名称不能为空" };
  return { ok: true, data: { kind: "title", title: value.title.trim().slice(0, 80) } };
}

const CREATIVE_SKILL_STAGE_IDS = new Set<string>(creativeSkills.map((stage) => stage.id));

export type SkillFieldsInput = {
  stageId: CreativeSkillId;
  name: string;
  agent: string;
  description: string;
  instructions: string;
};

export type SkillCommandInput =
  | ({ action: "create" } & SkillFieldsInput)
  | ({ action: "update"; id: string } & SkillFieldsInput)
  | { action: "activate"; id: string }
  | { action: "delete"; id: string };

function parseSkillFields(value: Record<string, unknown>): ValidationResult<SkillFieldsInput> {
  const stageId = parseBoundedString(value.stageId, "所属模块", 64);
  if (!stageId.ok) return stageId;
  if (!CREATIVE_SKILL_STAGE_IDS.has(stageId.data))
    return { ok: false, error: "请选择有效的工作流模块。" };
  const name = parseBoundedString(value.name, "Skill 名称", 60);
  if (!name.ok) return name;
  const agent = parseBoundedString(value.agent, "角色名称", 60);
  if (!agent.ok) return agent;
  const description = parseBoundedString(value.description, "功能说明", 240);
  if (!description.ok) return description;
  const instructions = parseBoundedString(value.instructions, "指令内容", 20_000);
  if (!instructions.ok) return instructions;
  return {
    ok: true,
    data: {
      stageId: stageId.data as CreativeSkillId,
      name: name.data,
      agent: agent.data,
      description: description.data,
      instructions: instructions.data,
    },
  };
}

export function parseSkillsCommand(value: unknown): ValidationResult<SkillCommandInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.action !== "string") return { ok: false, error: "请求内容不完整。" };
  if (value.action === "create") {
    const fields = parseSkillFields(value);
    if (!fields.ok) return fields;
    return { ok: true, data: { action: "create", ...fields.data } };
  }
  if (value.action === "update") {
    const id = parseBoundedString(value.id, "Skill", 120);
    if (!id.ok) return id;
    const fields = parseSkillFields(value);
    if (!fields.ok) return fields;
    return { ok: true, data: { action: "update", id: id.data, ...fields.data } };
  }
  if (value.action === "activate") {
    const id = parseBoundedString(value.id, "Skill", 120);
    if (!id.ok) return id;
    return { ok: true, data: { action: "activate", id: id.data } };
  }
  if (value.action === "delete") {
    const id = parseBoundedString(value.id, "Skill", 120);
    if (!id.ok) return id;
    return { ok: true, data: { action: "delete", id: id.data } };
  }
  return { ok: false, error: "不支持的 Skill 操作。" };
}

export { parseSettingsCommand, parseVideoProviderInput } from "./settings-validation";

export type LoginInput = { username: string; password: string };

export function parseLoginInput(value: unknown): ValidationResult<LoginInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const username =
    typeof value.username === "string"
      ? value.username.trim()
      : typeof value.password === "string" && typeof value.username !== "string"
        ? "owner"
        : "";
  // Backward-compatible: password-only body logs in as owner during migration.
  const password = typeof value.password === "string" ? value.password : "";
  if (!password) return { ok: false, error: "请输入密码。" };
  if (password.length < 8) return { ok: false, error: "密码至少 8 个字符。" };
  const resolvedUsername = username || (typeof value.username !== "string" ? "owner" : "");
  if (!resolvedUsername) return { ok: false, error: "请输入账号。" };
  return { ok: true, data: { username: resolvedUsername, password } };
}

export type RegisterInputBody = {
  username: string;
  displayName: string;
  password: string;
  confirmPassword: string;
  phone: string;
  smsCode: string;
  inviteCode?: string;
};

export function parseRegisterInput(value: unknown): ValidationResult<RegisterInputBody> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.username !== "string" || !value.username.trim())
    return { ok: false, error: "请填写用户名。" };
  if (typeof value.displayName !== "string" || !value.displayName.trim())
    return { ok: false, error: "请填写显示名。" };
  if (typeof value.password !== "string") return { ok: false, error: "请输入密码。" };
  if (typeof value.confirmPassword !== "string") return { ok: false, error: "请再次输入密码。" };
  if (typeof value.phone !== "string" || !value.phone.trim())
    return { ok: false, error: "请填写手机号。" };
  if (typeof value.smsCode !== "string" || !value.smsCode.trim())
    return { ok: false, error: "请填写短信验证码。" };
  const inviteCode =
    typeof value.inviteCode === "string" && value.inviteCode.trim()
      ? value.inviteCode.trim()
      : undefined;
  return {
    ok: true,
    data: {
      username: value.username.trim(),
      displayName: value.displayName.trim(),
      password: value.password,
      confirmPassword: value.confirmPassword,
      phone: value.phone.trim(),
      smsCode: value.smsCode.trim(),
      inviteCode,
    },
  };
}

export type SmsSendInput = {
  phone: string;
  purpose: "register" | "rebind_phone";
};

export function parseSmsSendInput(value: unknown): ValidationResult<SmsSendInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.phone !== "string" || !value.phone.trim())
    return { ok: false, error: "请填写手机号。" };
  if (value.purpose !== "register" && value.purpose !== "rebind_phone")
    return { ok: false, error: "验证码用途无效。" };
  return { ok: true, data: { phone: value.phone.trim(), purpose: value.purpose } };
}

export type EmailBindSendInput = { email: string };

export function parseEmailBindSendInput(value: unknown): ValidationResult<EmailBindSendInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.email !== "string" || !value.email.trim())
    return { ok: false, error: "请填写邮箱。" };
  return { ok: true, data: { email: value.email.trim() } };
}

export type EmailBindConfirmInput = { email: string; code: string };

export function parseEmailBindConfirmInput(
  value: unknown,
): ValidationResult<EmailBindConfirmInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.email !== "string" || !value.email.trim())
    return { ok: false, error: "请填写邮箱。" };
  if (typeof value.code !== "string" || !value.code.trim())
    return { ok: false, error: "请填写邮箱验证码。" };
  return { ok: true, data: { email: value.email.trim(), code: value.code.trim() } };
}

export type PhoneRebindInput = { phone: string; smsCode: string };

export function parsePhoneRebindInput(value: unknown): ValidationResult<PhoneRebindInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.phone !== "string" || !value.phone.trim())
    return { ok: false, error: "请填写手机号。" };
  if (typeof value.smsCode !== "string" || !value.smsCode.trim())
    return { ok: false, error: "请填写短信验证码。" };
  return { ok: true, data: { phone: value.phone.trim(), smsCode: value.smsCode.trim() } };
}

export type AdminUserPatchInput = { active?: boolean };

export function parseAdminUserPatchInput(value: unknown): ValidationResult<AdminUserPatchInput> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const patch: AdminUserPatchInput = {};
  if (value.active !== undefined) {
    if (typeof value.active !== "boolean") return { ok: false, error: "active 须为布尔值。" };
    patch.active = value.active;
  }
  if (patch.active === undefined) return { ok: false, error: "没有可更新的字段。" };
  return { ok: true, data: patch };
}

export function parseTeamMemberCreateInput(value: unknown): ValidationResult<{
  username: string;
  displayName: string;
  password: string;
  role: "admin" | "editor" | "viewer";
  monthlyLimitCents?: number | null;
}> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.username !== "string" || !value.username.trim())
    return { ok: false, error: "请填写用户名。" };
  if (typeof value.password !== "string" || value.password.length < 12)
    return { ok: false, error: "密码至少 12 个字符。" };
  if (value.role !== "admin" && value.role !== "editor" && value.role !== "viewer")
    return { ok: false, error: "角色无效。" };
  let monthlyLimitCents: number | null | undefined;
  if (value.monthlyLimitCents !== undefined) {
    if (value.monthlyLimitCents === null) monthlyLimitCents = null;
    else if (
      typeof value.monthlyLimitCents !== "number" ||
      !Number.isFinite(value.monthlyLimitCents) ||
      value.monthlyLimitCents < 0
    ) {
      return { ok: false, error: "席位月额度无效。" };
    } else monthlyLimitCents = Math.round(value.monthlyLimitCents);
  }
  return {
    ok: true,
    data: {
      username: value.username.trim(),
      displayName:
        typeof value.displayName === "string" && value.displayName.trim()
          ? value.displayName.trim()
          : value.username.trim(),
      password: value.password,
      role: value.role,
      monthlyLimitCents,
    },
  };
}

export function parseTeamMemberPatchInput(value: unknown): ValidationResult<{
  userId: string;
  patch: {
    displayName?: string;
    role?: "admin" | "editor" | "viewer";
    monthlyLimitCents?: number | null;
    password?: string;
  };
}> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.userId !== "string" || !value.userId.trim())
    return { ok: false, error: "请提供成员编号。" };
  const patch: {
    displayName?: string;
    role?: "admin" | "editor" | "viewer";
    monthlyLimitCents?: number | null;
    password?: string;
  } = {};
  if (value.displayName !== undefined) {
    if (typeof value.displayName !== "string" || !value.displayName.trim())
      return { ok: false, error: "显示名无效。" };
    patch.displayName = value.displayName.trim();
  }
  if (value.role !== undefined) {
    if (value.role !== "admin" && value.role !== "editor" && value.role !== "viewer")
      return { ok: false, error: "角色无效。" };
    patch.role = value.role;
  }
  if (value.monthlyLimitCents !== undefined) {
    if (value.monthlyLimitCents === null) patch.monthlyLimitCents = null;
    else if (
      typeof value.monthlyLimitCents !== "number" ||
      !Number.isFinite(value.monthlyLimitCents) ||
      value.monthlyLimitCents < 0
    ) {
      return { ok: false, error: "席位月额度无效。" };
    } else patch.monthlyLimitCents = Math.round(value.monthlyLimitCents);
  }
  if (value.password !== undefined) {
    if (typeof value.password !== "string" || value.password.length < 12)
      return { ok: false, error: "密码至少 12 个字符。" };
    patch.password = value.password;
  }
  if (Object.keys(patch).length === 0) return { ok: false, error: "没有可更新的字段。" };
  return { ok: true, data: { userId: value.userId, patch } };
}

export function parseTeamBudgetInput(value: unknown): ValidationResult<{
  teamMonthlyLimitCents?: number | null;
  projectId?: string;
  projectLimitCents?: number | null;
  rate?: {
    category: "text" | "image" | "video" | "other";
    unit: string;
    unitCostCents: number;
    label: string;
  };
}> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  const data: {
    teamMonthlyLimitCents?: number | null;
    projectId?: string;
    projectLimitCents?: number | null;
    rate?: {
      category: "text" | "image" | "video" | "other";
      unit: string;
      unitCostCents: number;
      label: string;
    };
  } = {};
  if (value.teamMonthlyLimitCents !== undefined) {
    if (value.teamMonthlyLimitCents === null) data.teamMonthlyLimitCents = null;
    else if (
      typeof value.teamMonthlyLimitCents !== "number" ||
      !Number.isFinite(value.teamMonthlyLimitCents) ||
      value.teamMonthlyLimitCents < 0
    ) {
      return { ok: false, error: "团队月预算无效。" };
    } else data.teamMonthlyLimitCents = Math.round(value.teamMonthlyLimitCents);
  }
  if (value.projectId !== undefined || value.projectLimitCents !== undefined) {
    if (typeof value.projectId !== "string" || !UUID_PATTERN.test(value.projectId))
      return { ok: false, error: "项目编号无效。" };
    data.projectId = value.projectId;
    if (value.projectLimitCents === null) data.projectLimitCents = null;
    else if (
      typeof value.projectLimitCents !== "number" ||
      !Number.isFinite(value.projectLimitCents) ||
      value.projectLimitCents < 0
    ) {
      return { ok: false, error: "项目预算无效。" };
    } else data.projectLimitCents = Math.round(value.projectLimitCents);
  }
  if (value.rate !== undefined) {
    if (!isRecord(value.rate)) return { ok: false, error: "单价卡无效。" };
    const category = value.rate.category;
    if (
      category !== "text" &&
      category !== "image" &&
      category !== "video" &&
      category !== "other"
    ) {
      return { ok: false, error: "单价类别无效。" };
    }
    if (typeof value.rate.unit !== "string" || !value.rate.unit.trim())
      return { ok: false, error: "计价单位无效。" };
    if (
      typeof value.rate.unitCostCents !== "number" ||
      !Number.isFinite(value.rate.unitCostCents) ||
      value.rate.unitCostCents < 0
    ) {
      return { ok: false, error: "单价无效。" };
    }
    if (typeof value.rate.label !== "string" || !value.rate.label.trim())
      return { ok: false, error: "单价名称无效。" };
    data.rate = {
      category,
      unit: value.rate.unit.trim(),
      unitCostCents: Math.round(value.rate.unitCostCents),
      label: value.rate.label.trim(),
    };
  }
  if (
    data.teamMonthlyLimitCents === undefined &&
    data.projectId === undefined &&
    data.rate === undefined
  ) {
    return { ok: false, error: "没有可更新的预算字段。" };
  }
  return { ok: true, data };
}

export function parseTeamAssetCreateInput(value: unknown): ValidationResult<{
  name: string;
  payload: Record<string, unknown>;
}> {
  if (!isRecord(value)) return { ok: false, error: "请求内容必须是 JSON 对象。" };
  if (typeof value.name !== "string" || !value.name.trim())
    return { ok: false, error: "请填写资产名称。" };
  if (!isRecord(value.payload)) return { ok: false, error: "资产内容必须是对象。" };
  return { ok: true, data: { name: value.name.trim(), payload: value.payload } };
}
