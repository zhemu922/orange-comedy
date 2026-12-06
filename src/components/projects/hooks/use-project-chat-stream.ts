"use client";

import type { MutableRefObject, RefObject } from "react";
import type { ChatProcessStep } from "@/components/chat/chat-types";
import type { ProjectBundle } from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { applyCreativeStreamEvent } from "@/components/chat/stream-turn";
import { streamApi } from "@/components/chat/stream";
import type { ProjectAssistantState } from "./use-project-assistant-state";

export function useProjectChatStream(
  bundle: ProjectBundle | null,
  active: RefObject<boolean>,
  state: ProjectAssistantState,
) {
  const { setError, setNotice } = useWorkspace();
  const {
    setProjectChat,
    projectChatTarget,
    setProjectChatInput,
    setProjectChatBusy,
    setProjectLiveReply,
    setProjectProcessSteps,
    setProjectChatPendingLabel,
    projectProcessRef,
  } = state;

  async function sendFreeChat(text: string, retrying: boolean) {
    if (!bundle) return;
    if (!retrying) setProjectChat((current) => [...current, { role: "user", text }]);
    setProjectChatInput("");
    setProjectChatBusy(true);
    projectProcessRef.current = [];
    setProjectProcessSteps([]);
    setProjectLiveReply("");
    setError("");
    try {
      const result = await streamApi<{ reply: string; agentLabel?: string }>(
        `/api/projects/${bundle.id}/creative-chat`,
        {
          method: "POST",
          body: JSON.stringify({
            message: text,
            target: projectChatTarget,
            retry: retrying,
          }),
        },
        (event) => {
          if (!active.current) return;
          applyCreativeStreamEvent(
            projectProcessRef as MutableRefObject<ChatProcessStep[]>,
            {
              setPendingLabel: setProjectChatPendingLabel,
              setProcessSteps: setProjectProcessSteps,
              setLiveReply: setProjectLiveReply,
            },
            event,
          );
        },
      );
      if (!active.current) return;
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: result.reply,
          processSteps: projectProcessRef.current,
          agentLabel: result.agentLabel,
        },
      ]);
      setProjectLiveReply("");
      setNotice("本轮创作对话已完成。");
    } catch (e) {
      if (!active.current) return;
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setProjectLiveReply("");
      setError(message);
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `这次没有完成：${message}`,
          processSteps: projectProcessRef.current,
          quickReplies: ["重试本轮"],
        },
      ]);
    } finally {
      if (active.current) setProjectChatBusy(false);
    }
  }

  return { sendFreeChat };
}
