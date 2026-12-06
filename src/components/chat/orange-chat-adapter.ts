import type { AppendMessage, ThreadMessageLike } from "@assistant-ui/react";
import type { ChatMessage } from "@/components/chat/chat-types";

export const ORANGE_CHAT_MESSAGE_KEY = "orangeMessage";

export type OrangeChatMessageMeta = {
  [ORANGE_CHAT_MESSAGE_KEY]: ChatMessage;
};

export function convertOrangeChatMessage(message: ChatMessage, index: number): ThreadMessageLike {
  return {
    id: `orange-${message.role}-${index}`,
    role: message.role,
    content: message.text || " ",
    metadata: {
      custom: {
        [ORANGE_CHAT_MESSAGE_KEY]: message,
      } satisfies OrangeChatMessageMeta,
    },
  };
}

export function extractAppendMessageText(message: AppendMessage): string {
  return message.content
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => part.text)
    .join("")
    .trim();
}

export function readOrangeChatMessage(
  metadata: { custom?: Record<string, unknown> } | undefined,
): ChatMessage | null {
  const value = metadata?.custom?.[ORANGE_CHAT_MESSAGE_KEY];
  if (!value || typeof value !== "object") return null;
  const candidate = value as ChatMessage;
  if (candidate.role !== "user" && candidate.role !== "assistant") return null;
  if (typeof candidate.text !== "string") return null;
  return candidate;
}
