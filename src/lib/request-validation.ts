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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
