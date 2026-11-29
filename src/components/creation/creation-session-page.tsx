"use client";

import type {
  ChatMessage,
  ChatProcessStep,
  CreationPlan,
  CreativeResearchData,
} from "@/components/chat/chat-types";
import { restoreChatMessages } from "@/components/chat/restore-messages";
import { api } from "@/components/client-api";
import { CreationConversationWorkspace } from "@/components/creation/creation-conversation";
import { loadWorkspaceRoute } from "@/components/workspace/workspace-route-loader";
import type { CreationSessionRecord } from "@/lib/types";
import { resolveWorkspaceRoute, workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useWorkspace } from "@/components/workspace/workspace-provider";

import { streamApi, updateChatProcess } from "@/components/chat/stream";
import { usePageActivity } from "@/components/workspace/use-page-activity";
import { WorkspaceLoading } from "@/components/workspace/workspace-loading";
export function CreationSessionPage({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const active = usePageActivity();
  const { setError, setNotice, refreshProjects, refreshCreativeSessions, setBusySessionId } =
    useWorkspace();
  const [loading, setLoading] = useState(true);
  const [creationSessionId, setCreationSessionId] = useState(sessionId);
  const [creationChat, setCreationChat] = useState<ChatMessage[]>([]);
  const [creationPlan, setCreationPlan] = useState<CreationPlan | null>(null);
  const [creationChatInput, setCreationChatInput] = useState("");
  const [creationChatBusy, setCreationChatBusy] = useState(false);
  const [creationPendingLabel, setCreationPendingLabel] = useState("AI 创作助手");
  const [creationLiveReply, setCreationLiveReply] = useState("");
  const [creationProcessSteps, setCreationProcessSteps] = useState<ChatProcessStep[]>([]);
  const creationProcessRef = useRef<ChatProcessStep[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void loadWorkspaceRoute(
      resolveWorkspaceRoute(workspacePaths.session(sessionId)),
      api,
      controller.signal,
    )
      .then(({ session, redirectTo }) => {
        if (controller.signal.aborted) return;
        if (redirectTo) {
          router.replace(redirectTo);
          return;
        }
        if (session) {
          setCreationChat(restoreChatMessages(session.messages));
          setCreationPlan(session.currentDraft as CreationPlan | null);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : "会话读取失败");
          router.replace(workspacePaths.sessions);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [sessionId, router, setError]);
  useEffect(() => {
    setBusySessionId(creationChatBusy ? sessionId : "");
    return () => setBusySessionId("");
  }, [creationChatBusy, sessionId, setBusySessionId]);
  async function openCreatedProject(projectId: string) {
    await Promise.all([refreshProjects(), refreshCreativeSessions()]);
    if (!active.current) return;
    setNotice("项目已创建，正在生成故事与人物。完成后请确认方向，再编写首集。");
    router.push(workspacePaths.project(projectId));
  }
  async function sendCreationChat(message?: string) {
    const requestedText = (message ?? creationChatInput).trim();
    const text =
      requestedText === "重试本轮"
        ? ([...creationChat].reverse().find((item) => item.role === "user")?.text ?? "")
        : requestedText;
    const retrying = requestedText === "重试本轮";
    if (!text || creationChatBusy) return;
    setCreationPendingLabel("AI 创作助手");
    if (!retrying) setCreationChat((current) => [...current, { role: "user", text }]);
    setCreationChatInput("");
    setCreationChatBusy(true);
    creationProcessRef.current = [];
    setCreationProcessSteps([]);
    setCreationLiveReply("");
    setError("");
    try {
      const result = await streamApi<{
        reply: string;
        draft: CreationPlan;
        readyToCreate: boolean;
        awaitingConfirmation?: boolean;
        sessionId?: string;
        projectCreated?: { projectId: string; jobId: string; title: string } | null;
        agentLabel?: string;
        showPlan?: boolean;
        research?: CreativeResearchData;
      }>(
        "/api/creative-chat",
        {
          method: "POST",
          body: JSON.stringify({
            sessionId: creationSessionId,
            message: text,
            history: creationChat,
            currentDraft: creationPlan,
            retry: retrying,
          }),
        },
        (event) => {
          if (!active.current) return;
          if (event.type === "intent" && event.agentLabel)
            setCreationPendingLabel(event.agentLabel);
          if (event.type === "session" && typeof event.sessionId === "string") {
            setCreationSessionId(event.sessionId);
          }
          updateChatProcess(creationProcessRef, setCreationProcessSteps, event);
          if (event.type === "delta" && event.text)
            setCreationLiveReply((current) => current + event.text);
          if (event.type === "delta_reset") setCreationLiveReply("");
        },
      );
      if (!active.current) return;
      const previousMessages = result.projectCreated
        ? creationChat.map((item) => ({ ...item, quickReplies: undefined }))
        : creationChat;
      const hasStoryDraft =
        result.draft.direction.trim().length >= 24 &&
        Boolean(result.draft.title || result.draft.genre);
      const conversation = [
        ...previousMessages,
        ...(retrying ? [] : [{ role: "user" as const, text }]),
        {
          role: "assistant" as const,
          text: result.reply,
          processSteps: creationProcessRef.current,
          agentLabel: result.agentLabel,
          research: result.research,
          plan:
            result.showPlan === false
              ? undefined
              : hasStoryDraft || result.awaitingConfirmation || result.projectCreated
                ? result.draft
                : undefined,
          quickReplies: result.awaitingConfirmation
            ? ["确认开始创作", "我想再调整一下"]
            : undefined,
        },
      ];
      setCreationChat(conversation);
      setCreationLiveReply("");
      setCreationPlan(result.draft);
      if (result.sessionId) setCreationSessionId(result.sessionId);
      if (result.projectCreated) await openCreatedProject(result.projectCreated.projectId);
      else setNotice("本轮创作对话已完成，请查看回复。");
    } catch (e) {
      if (!active.current) return;
      const message = e instanceof Error ? e.message : "AI 对话失败";
      setCreationLiveReply("");
      setError(message);
      setCreationChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `这次没有完成：${message}`,
          processSteps: creationProcessRef.current,
          quickReplies: ["重试本轮"],
        },
      ]);
    } finally {
      if (active.current) setCreationChatBusy(false);
      void refreshCreativeSessions().catch(() => undefined);
    }
  }
  useEffect(() => {
    if (loading || creationChatBusy || creationChat.at(-1)?.role !== "user") return;
    let stopped = false;
    const sync = async () => {
      try {
        const { session } = await api<{ session: CreationSessionRecord }>(
          `/api/creative-chat/session?sessionId=${encodeURIComponent(sessionId)}`,
        );
        if (stopped) return;
        if (session.status === "created" && session.projectId) {
          router.replace(workspacePaths.project(session.projectId));
          return;
        }
        if (session.messages.at(-1)?.role === "assistant") {
          setCreationChat(restoreChatMessages(session.messages));
          setCreationPlan(session.currentDraft as CreationPlan | null);
        }
      } catch {
        /* A transient restore failure leaves the saved conversation visible. */
      }
    };
    const timer = window.setInterval(() => void sync(), 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [loading, creationChatBusy, creationChat, sessionId, router]);
  if (loading) return <WorkspaceLoading />;
  return (
    <div className="module-view module-view-new-session">
      <CreationConversationWorkspace
        chat={creationChat}
        chatInput={creationChatInput}
        onChatInputChange={setCreationChatInput}
        onSendChat={sendCreationChat}
        chatBusy={creationChatBusy}
        liveReply={creationLiveReply}
        processSteps={creationProcessSteps}
        pendingLabel={creationPendingLabel}
        onCancel={() => router.push(workspacePaths.sessions)}
      />
    </div>
  );
}
