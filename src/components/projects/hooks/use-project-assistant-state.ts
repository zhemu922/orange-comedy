"use client";

import type {
  AIEditCandidate,
  AIEditTarget,
  ChatMessage,
  ChatProcessStep,
} from "@/components/chat/chat-types";
import { workspacePaths } from "@/lib/workspace-routes";
import type { ProjectBundle } from "@/lib/types";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function useProjectAssistantState(
  initialMessages: ChatMessage[],
  initialAssistantOpen: boolean,
  bundle: ProjectBundle | null,
) {
  const router = useRouter();
  const [projectChat, setProjectChat] = useState<ChatMessage[]>(initialMessages);
  const [projectChatOpen, setProjectChatOpen] = useState(initialAssistantOpen);
  const [projectChatTarget, setProjectChatTarget] = useState("项目整体");
  const [projectChatInput, setProjectChatInput] = useState("");
  const [projectChatBusy, setProjectChatBusy] = useState(false);
  const [projectLiveReply, setProjectLiveReply] = useState("");
  const [projectProcessSteps, setProjectProcessSteps] = useState<ChatProcessStep[]>([]);
  const [projectChatPendingLabel, setProjectChatPendingLabel] = useState("AI 创作助手");
  const projectProcessRef = useRef<ChatProcessStep[]>([]);
  const [aiEditTarget, setAIEditTarget] = useState<AIEditTarget | null>(null);
  const [aiEditField, setAIEditField] = useState("");
  const [aiEditCandidate, setAIEditCandidate] = useState<AIEditCandidate | null>(null);
  const [revisionModelId, setRevisionModelId] = useState("");
  const initialOpenConsumed = useRef(false);

  useEffect(() => {
    if (!initialAssistantOpen) {
      initialOpenConsumed.current = false;
      return;
    }
    if (!bundle || initialOpenConsumed.current) return;
    initialOpenConsumed.current = true;
    setProjectChatOpen(true);
    router.replace(workspacePaths.project(bundle.id), { scroll: false });
  }, [bundle, initialAssistantOpen, router]);

  function openProjectAssistant() {
    if (!bundle) return;
    setAIEditTarget(null);
    setAIEditCandidate(null);
    setProjectChatTarget("项目整体");
    setProjectChatOpen(true);
  }

  return {
    projectChat,
    setProjectChat,
    projectChatOpen,
    setProjectChatOpen,
    projectChatTarget,
    setProjectChatTarget,
    projectChatInput,
    setProjectChatInput,
    projectChatBusy,
    setProjectChatBusy,
    projectLiveReply,
    setProjectLiveReply,
    projectProcessSteps,
    setProjectProcessSteps,
    projectChatPendingLabel,
    setProjectChatPendingLabel,
    projectProcessRef,
    aiEditTarget,
    setAIEditTarget,
    aiEditField,
    setAIEditField,
    aiEditCandidate,
    setAIEditCandidate,
    revisionModelId,
    setRevisionModelId,
    openProjectAssistant,
  };
}

export type ProjectAssistantState = ReturnType<typeof useProjectAssistantState>;
