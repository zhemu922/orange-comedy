"use client";

import { restoreChatMessages } from "@/components/chat/restore-messages";
import { api } from "@/components/client-api";
import { usePageActivity } from "@/components/workspace/use-page-activity";
import type { ProjectData } from "@/components/projects/hooks/use-project-data";
import type { ProjectBundle } from "@/lib/types";
import { useEffect } from "react";
import type { ProjectAssets } from "./use-project-assets";
import { useProjectAssistantState } from "./use-project-assistant-state";
import { useProjectFieldRevision } from "./use-project-field-revision";
import { useProjectChatStream } from "./use-project-chat-stream";

export function useProjectAssistant(
  data: ProjectData,
  assets: ProjectAssets,
  initialAssistantOpen = false,
) {
  const {
    bundle,
    loadProject,
    setBusy,
    scriptDrafts,
    setScriptDrafts,
    initialMessages,
    activeJobId,
  } = data;
  const active = usePageActivity();
  const state = useProjectAssistantState(initialMessages, initialAssistantOpen, bundle);
  const fieldRevision = useProjectFieldRevision(
    bundle,
    assets,
    scriptDrafts,
    setScriptDrafts,
    loadProject,
    setBusy,
    activeJobId,
    state,
  );
  const { sendFreeChat } = useProjectChatStream(bundle, active, state);

  const { projectChat, projectChatBusy, setProjectChat } = state;
  // Soft navigation leaves the SSE request running; remount with a trailing user
  // turn should pick up the assistant reply once SQLite has it (same idea as creation).
  useEffect(() => {
    if (!bundle || projectChatBusy || projectChat.at(-1)?.role !== "user") return;
    const projectId = bundle.id;
    let stopped = false;
    const controller = new AbortController();
    const sync = async () => {
      try {
        const next = await api<ProjectBundle>(`/api/projects/${projectId}`, {
          signal: controller.signal,
        });
        if (stopped) return;
        const messages = restoreChatMessages(next.chatMessages ?? []);
        if (messages.at(-1)?.role === "assistant") {
          setProjectChat(messages);
        }
      } catch {
        /* Transient restore failure leaves the visible conversation unchanged. */
      }
    };
    const timer = window.setInterval(() => void sync(), 2000);
    return () => {
      stopped = true;
      controller.abort();
      window.clearInterval(timer);
    };
  }, [bundle, projectChat, projectChatBusy, setProjectChat]);

  async function sendProjectChat(message?: string) {
    if (!bundle) return;
    const requestedText = (message ?? state.projectChatInput).trim();
    const retrying = requestedText === "重试本轮";
    const text = retrying
      ? ([...state.projectChat]
          .reverse()
          .find(
            (item) =>
              item.role === "user" &&
              (!state.aiEditTarget ||
                item.target ===
                  `${state.aiEditTarget.kind}:${state.aiEditTarget.assetId}:${state.aiEditField}`),
          )?.text ?? "")
      : requestedText;
    if (!text || state.projectChatBusy) return;
    state.setProjectChatPendingLabel(state.aiEditTarget ? "AI 字段修改助手" : "AI 创作助手");
    if (state.aiEditTarget) {
      await fieldRevision.reviseField(text, retrying);
      return;
    }
    await sendFreeChat(text, retrying);
  }

  return {
    projectChat: state.projectChat,
    setProjectChat: state.setProjectChat,
    projectChatOpen: state.projectChatOpen,
    setProjectChatOpen: state.setProjectChatOpen,
    projectChatTarget: state.projectChatTarget,
    setProjectChatTarget: state.setProjectChatTarget,
    projectChatInput: state.projectChatInput,
    setProjectChatInput: state.setProjectChatInput,
    projectChatBusy: state.projectChatBusy,
    projectLiveReply: state.projectLiveReply,
    projectProcessSteps: state.projectProcessSteps,
    setProjectProcessSteps: state.setProjectProcessSteps,
    projectChatPendingLabel: state.projectChatPendingLabel,
    aiEditTarget: state.aiEditTarget,
    setAIEditTarget: state.setAIEditTarget,
    aiEditField: state.aiEditField,
    aiEditCandidate: state.aiEditCandidate,
    setAIEditCandidate: state.setAIEditCandidate,
    revisionModelId: state.revisionModelId,
    setRevisionModelId: state.setRevisionModelId,
    openAIEdit: fieldRevision.openAIEdit,
    selectAIEditField: fieldRevision.selectAIEditField,
    applyAIEditCandidate: fieldRevision.applyAIEditCandidate,
    sendProjectChat,
    openProjectAssistant: state.openProjectAssistant,
  };
}

export type ProjectAssistant = ReturnType<typeof useProjectAssistant>;
