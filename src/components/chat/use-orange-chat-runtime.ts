"use client";

import { useExternalStoreRuntime } from "@assistant-ui/react";
import { useCallback, useMemo } from "react";
import type { ChatMessage } from "@/components/chat/chat-types";
import {
  convertOrangeChatMessage,
  extractAppendMessageText,
} from "@/components/chat/orange-chat-adapter";

export function useOrangeChatRuntime({
  chat,
  chatBusy,
  onSendChat,
  minSendLength = 2,
}: {
  chat: ChatMessage[];
  chatBusy: boolean;
  onSendChat: (message?: string) => void;
  minSendLength?: number;
}) {
  const handleNew = useCallback(
    async (message: Parameters<typeof extractAppendMessageText>[0]) => {
      const text = extractAppendMessageText(message);
      if (text.length < minSendLength) return;
      onSendChat(text);
    },
    [minSendLength, onSendChat],
  );

  const adapter = useMemo(
    () => ({
      messages: chat,
      isRunning: chatBusy,
      isSendDisabled: chatBusy,
      convertMessage: convertOrangeChatMessage,
      onNew: handleNew,
    }),
    [chat, chatBusy, handleNew],
  );

  return useExternalStoreRuntime(adapter);
}
