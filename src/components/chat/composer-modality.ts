import type { AIEditTarget, ChatModelKind } from "@/components/chat/chat-types";

export type ChatModelOption = {
  id: string;
  kind: ChatModelKind;
  modelId: string;
  label: string;
  meta: string;
};

export type ComposerModalitySlot = {
  kind: ChatModelKind;
  kindLabel: string;
  option: ChatModelOption | null;
  configured: boolean;
};

export const COMPOSER_KIND_LABEL: Record<ChatModelKind, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
};

const IMAGE_EDIT_FIELDS = new Set(["turnaroundPrompt", "negativePrompt", "imagePrompt"]);

const VIDEO_EDIT_FIELDS = new Set(["videoPrompt"]);

const MODALITY_KINDS: ChatModelKind[] = ["text", "image", "video"];

/** When editing a field, lock to matching modality; free chat returns null (all switchable). */
export function resolveComposerModality(
  aiEditTarget: AIEditTarget | null | undefined,
  aiEditField = "",
): ChatModelKind | null {
  if (!aiEditTarget) return null;
  const field = (aiEditField || aiEditTarget.field || "").trim();
  if (IMAGE_EDIT_FIELDS.has(field)) return "image";
  if (VIDEO_EDIT_FIELDS.has(field)) return "video";
  return "text";
}

export function buildComposerModalitySlots(options: ChatModelOption[]): ComposerModalitySlot[] {
  return MODALITY_KINDS.map((kind) => {
    const option = options.find((item) => item.kind === kind) ?? null;
    return {
      kind,
      kindLabel: COMPOSER_KIND_LABEL[kind],
      option,
      configured: Boolean(option),
    };
  });
}

export function resolveChatModelKind(
  options: ChatModelOption[],
  selectedId: string,
): ChatModelKind {
  return options.find((item) => item.id === selectedId)?.kind ?? "text";
}

export function parseChatModelOptionId(id: string): {
  kind: ChatModelKind;
  vendorId: string;
  modelId: string;
} | null {
  const kindSplit = id.indexOf(":");
  if (kindSplit <= 0) return null;
  const kind = id.slice(0, kindSplit) as ChatModelKind;
  if (kind !== "text" && kind !== "image" && kind !== "video") return null;
  const rest = id.slice(kindSplit + 1);
  const vendorSplit = rest.indexOf("::");
  if (vendorSplit <= 0) return null;
  const vendorId = rest.slice(0, vendorSplit);
  const modelId = rest.slice(vendorSplit + 2);
  if (!vendorId || !modelId) return null;
  return { kind, vendorId, modelId };
}
