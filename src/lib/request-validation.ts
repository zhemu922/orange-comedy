import {
  isAssetKind,
  isEditableAssetField,
  fieldRevisionMaxLength,
  type AssetKind,
} from "./asset-edit-fields";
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
  return {
    ok: true,
    data: { kind, field, assetId, instruction, currentValue, retry: value.retry === true },
  };
}

export { parseSettingsCommand, parseVideoProviderInput } from "./settings-validation";
