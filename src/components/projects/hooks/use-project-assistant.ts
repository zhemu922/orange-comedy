"use client";

import type {
  AIEditCandidate,
  AIEditRequest,
  AIEditTarget,
  ChatMessage,
  ChatProcessStep,
} from "@/components/chat/chat-types";
import { api } from "@/components/client-api";
import type { CharacterRecord, ShotRecord } from "@/lib/types";
import { workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import type { ProjectData } from "@/components/projects/hooks/use-project-data";
import { usePageActivity } from "@/components/workspace/use-page-activity";
import { useWorkspace } from "@/components/workspace/workspace-provider";

import { streamApi, updateChatProcess } from "@/components/chat/stream";
import { createProjectDiscussion } from "@/components/creation/session-api";
import { aiEditableFields } from "../project-edit-fields";
import type { ProjectAssets } from "./use-project-assets";
export function useProjectAssistant(
  data: ProjectData,
  assets: ProjectAssets,
  projectChatSessionId: string = "",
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
  const { saveStoryBible, saveCharacter, saveShot } = assets;
  const { setError, setNotice, refreshCreativeSessions, setBusySessionId } = useWorkspace();
  const router = useRouter();
  const active = usePageActivity();
  const [projectChat, setProjectChat] = useState<ChatMessage[]>(initialMessages);
  const [projectChatOpen, setProjectChatOpen] = useState(Boolean(projectChatSessionId));
  const [projectChatTarget, setProjectChatTarget] = useState(
    projectChatSessionId ? "项目整体" : "故事大纲",
  );
  const [projectChatInput, setProjectChatInput] = useState("");
  const [projectChatBusy, setProjectChatBusy] = useState(false);
  const [projectLiveReply, setProjectLiveReply] = useState("");
  const [projectProcessSteps, setProjectProcessSteps] = useState<ChatProcessStep[]>([]);
  const [projectChatPendingLabel, setProjectChatPendingLabel] = useState("AI 创作助手");
  const projectProcessRef = useRef<ChatProcessStep[]>([]);
  const [aiEditTarget, setAIEditTarget] = useState<AIEditTarget | null>(null);
  const [aiEditField, setAIEditField] = useState("");
  const [aiEditCandidate, setAIEditCandidate] = useState<AIEditCandidate | null>(null);
  useEffect(() => {
    setBusySessionId(projectChatBusy ? projectChatSessionId : "");
    return () => setBusySessionId("");
  }, [projectChatBusy, projectChatSessionId, setBusySessionId]);
  async function startProjectSession(id: string) {
    if (!bundle) return;
    try {
      const session = await createProjectDiscussion(bundle);
      await refreshCreativeSessions();
      if (!active.current) return;
      router.push(workspacePaths.discussion(id, session.id));
    } catch (e) {
      if (!active.current) return;
      setError(e instanceof Error ? e.message : "无法创建项目会话");
    }
  }
  function openProjectAssistant() {
    if (!bundle) return;
    if (projectChatSessionId) {
      setProjectChatOpen(true);
      return;
    }
    void startProjectSession(bundle.id);
  }
  function persistProjectSessionMessage(
    role: "user" | "assistant",
    text: string,
    metadata?: Record<string, unknown>,
  ) {
    if (!projectChatSessionId) return;
    void api(`/api/creative-chat/session?sessionId=${encodeURIComponent(projectChatSessionId)}`, {
      method: "PATCH",
      body: JSON.stringify({ role, text, metadata }),
    })
      .then(() => refreshCreativeSessions())
      .catch((error) => setError(error instanceof Error ? error.message : "会话记录保存失败。"));
  }

  function openAIEdit(request: AIEditRequest) {
    if (!bundle) return;
    let asset: Record<string, string> | undefined;
    if (request.kind === "storyBible") {
      if (request.assetId !== bundle.id) return;
      const bible = bundle.storyBible ?? {
        logline: bundle.direction,
        world: "",
        seasonArc: "",
        visualContract: bundle.visualStyle,
        audience: "",
      };
      asset = { ...bible };
    } else if (request.kind === "episode") {
      const episode = bundle.episodes.find((item) => item.id === request.assetId);
      if (!episode) return;
      asset = {
        title: episode.title,
        outline: episode.outline,
        hook: episode.hook,
        foreshadowing: episode.foreshadowing ?? "",
        cliffhanger: episode.cliffhanger,
        script: scriptDrafts[episode.id] ?? episode.script,
      };
    } else if (request.kind === "character") {
      const character = bundle.characters.find((item) => item.id === request.assetId);
      if (!character) return;
      asset = Object.fromEntries(
        aiEditableFields.character.map(({ key }) => [
          key,
          String(character[key as keyof CharacterRecord] ?? ""),
        ]),
      ) as Record<string, string>;
    } else {
      const shot = bundle.shots.find((item) => item.id === request.assetId);
      if (!shot) return;
      asset = Object.fromEntries(
        aiEditableFields.shot.map(({ key }) => [key, String(shot[key as keyof ShotRecord] ?? "")]),
      ) as Record<string, string>;
    }
    if (request.currentValues)
      asset = {
        ...asset,
        ...Object.fromEntries(
          Object.entries(request.currentValues).map(([key, value]) => [key, String(value)]),
        ),
      };
    const fields = aiEditableFields[request.kind]
      .filter(({ key }) => !request.field || key === request.field)
      .map(({ key, label }) => ({ key, label, value: asset?.[key] ?? "" }));
    if (!fields.length) return;
    const assetTarget = `${request.kind}:${request.assetId}:`;
    const restoredCandidate = [...projectChat]
      .reverse()
      .find(
        (message) =>
          message.role === "assistant" &&
          message.target?.startsWith(assetTarget) &&
          message.candidate,
      )?.candidate;
    const restoredField =
      restoredCandidate && fields.find(({ key }) => key === restoredCandidate.field);
    const candidate =
      restoredField && restoredCandidate && restoredField.value !== restoredCandidate.value
        ? restoredCandidate
        : null;
    setAIEditTarget({ ...request, fields });
    setAIEditField(request.field ?? candidate?.field ?? fields[0].key);
    setAIEditCandidate(candidate);
    setProjectChatTarget(request.title);
    setProjectChatInput("");
    setProjectChatOpen(true);
  }

  function selectAIEditField(field: string) {
    setAIEditField(field);
    if (!aiEditTarget) {
      setAIEditCandidate(null);
      return;
    }
    const target = `${aiEditTarget.kind}:${aiEditTarget.assetId}:${field}`;
    const candidate = [...projectChat]
      .reverse()
      .find(
        (message) => message.role === "assistant" && message.target === target && message.candidate,
      )?.candidate;
    const currentValue = aiEditTarget.fields.find((item) => item.key === field)?.value;
    setAIEditCandidate(candidate && candidate.value !== currentValue ? candidate : null);
  }

  async function applyAIEditCandidate() {
    if (!bundle || !aiEditTarget || !aiEditCandidate) return;
    if (activeJobId) {
      setError("请等当前任务结束后再应用修改，避免覆盖生成中的内容。");
      return;
    }
    const { kind, assetId } = aiEditTarget;
    const { field } = aiEditCandidate;
    let { value } = aiEditCandidate;
    if (kind === "shot" && field === "duration") {
      const duration = Number(value);
      if (!Number.isInteger(duration) || duration < 2 || duration > 15) {
        setError("镜头时长需为 2–15 秒的整数。");
        return;
      }
      value = String(duration);
    }
    let applied = false;
    if (aiEditTarget.onApply) {
      try {
        applied = (await aiEditTarget.onApply(field, value)) !== false;
      } catch (error) {
        setError(error instanceof Error ? error.message : "AI 修改保存失败");
      }
    } else if (kind === "storyBible") {
      const current = bundle.storyBible ?? {
        logline: bundle.direction,
        world: "",
        seasonArc: "",
        visualContract: bundle.visualStyle,
        audience: "",
      };
      applied = await saveStoryBible({ ...current, [field]: value });
    } else if (kind === "character") {
      applied = await saveCharacter(assetId, { [field]: value } as Partial<CharacterRecord>);
    } else if (kind === "shot") {
      applied = await saveShot(assetId, {
        [field]: field === "duration" ? Number(value) : value,
      } as Partial<ShotRecord>);
    } else {
      const episode = bundle.episodes.find((item) => item.id === assetId);
      if (!episode) return;
      setBusy(`ai-apply-${assetId}`);
      try {
        await api(`/api/episodes/${assetId}`, {
          method: "PATCH",
          body: JSON.stringify({ [field]: value }),
        });
        await loadProject(bundle.id);
        if (field === "script")
          setScriptDrafts((current) => {
            const next = { ...current };
            delete next[assetId];
            return next;
          });
        setNotice(
          `${aiEditableFields.episode.find((item) => item.key === field)?.label ?? "分集内容"}已应用并保存。`,
        );
        applied = true;
      } catch (error) {
        setError(error instanceof Error ? error.message : "分集内容保存失败");
      } finally {
        setBusy("");
      }
    }
    if (applied) {
      setProjectChatOpen(false);
      setAIEditTarget(null);
      setAIEditCandidate(null);
      setProjectChat((current) => [
        ...current,
        {
          role: "assistant",
          text: `已将「${aiEditableFields[kind].find((item) => item.key === field)?.label ?? field}」修改保存到项目。`,
        },
      ]);
      persistProjectSessionMessage(
        "assistant",
        `已将「${aiEditableFields[kind].find((item) => item.key === field)?.label ?? field}」修改保存到项目。`,
      );
    }
  }

  async function sendProjectChat(message?: string) {
    if (!bundle) return;
    const requestedText = (message ?? projectChatInput).trim();
    const retrying = requestedText === "重试本轮";
    const text = retrying
      ? ([...projectChat]
          .reverse()
          .find(
            (item) =>
              item.role === "user" &&
              (!aiEditTarget ||
                item.target === `${aiEditTarget.kind}:${aiEditTarget.assetId}:${aiEditField}`),
          )?.text ?? "")
      : requestedText;
    if (!text || projectChatBusy) return;
    setProjectChatPendingLabel(aiEditTarget ? "AI 字段修改助手" : "AI 创作助手");
    if (aiEditTarget) {
      if (text.length < 4) {
        setError("请至少输入 4 个字符的具体修改要求。");
        return;
      }
      const selectedField = aiEditTarget.fields.find((field) => field.key === aiEditField);
      if (!selectedField) {
        setError("请先选择要调整的字段。");
        return;
      }
      const target = `${aiEditTarget.kind}:${aiEditTarget.assetId}:${selectedField.key}`;
      if (!retrying) setProjectChat((current) => [...current, { role: "user", text, target }]);
      if (!retrying) persistProjectSessionMessage("user", text, { target });
      setProjectChatInput("");
      setProjectChatBusy(true);
      setAIEditCandidate(null);
      setError("");
      projectProcessRef.current = [];
      setProjectProcessSteps(projectProcessRef.current);
      try {
        const currentValue =
          aiEditCandidate?.field === selectedField.key
            ? aiEditCandidate.value
            : selectedField.value;
        const result = await streamApi<{ candidate: string; notes: string; agentLabel?: string }>(
          `/api/projects/${bundle.id}/revise-field`,
          {
            method: "POST",
            body: JSON.stringify({
              kind: aiEditTarget.kind,
              assetId: aiEditTarget.assetId,
              field: selectedField.key,
              currentValue,
              instruction: text,
              retry: retrying,
            }),
          },
          (event) => {
            if (event.type === "intent" && event.agentLabel)
              setProjectChatPendingLabel(event.agentLabel);
            updateChatProcess(projectProcessRef, setProjectProcessSteps, event);
            if (event.type === "delta" && event.text)
              setProjectLiveReply((current) => current + event.text);
            if (event.type === "delta_reset") setProjectLiveReply("");
          },
        );
        setProjectLiveReply("");
        setAIEditCandidate({
          field: selectedField.key,
          value: result.candidate,
          notes: result.notes,
        });
        setNotice("AI 修改稿已生成，请检查后应用。");
        setProjectChat((current) => [
          ...current,
          {
            role: "assistant",
            text: result.notes || `已为「${selectedField.label}」生成候选修改稿，请检查后再应用。`,
            target,
            candidate: {
              field: selectedField.key,
              value: result.candidate,
              notes: result.notes || "请检查候选稿，确认后应用。",
            },
            processSteps: projectProcessRef.current,
            agentLabel: result.agentLabel,
          },
        ]);
        persistProjectSessionMessage(
          "assistant",
          result.notes || `已为「${selectedField.label}」生成候选修改稿，请检查后再应用。`,
          {
            target,
            candidate: {
              field: selectedField.key,
              value: result.candidate,
              notes: result.notes || "请检查候选稿，确认后应用。",
            },
          },
        );
      } catch (error) {
        const messageText = error instanceof Error ? error.message : "AI 修改失败";
        setProjectLiveReply("");
        setError(messageText);
        setProjectProcessSteps((current) =>
          current.map((step) =>
            step.status === "running" ? { ...step, status: "failed", detail: messageText } : step,
          ),
        );
        setProjectChat((current) => [
          ...current,
          {
            role: "assistant",
            text: `这次没有生成修改稿：${messageText}`,
            target,
            processSteps: projectProcessRef.current,
            quickReplies: ["重试本轮"],
          },
        ]);
        persistProjectSessionMessage("assistant", `这次没有生成修改稿：${messageText}`, {
          target,
          quickReplies: ["重试本轮"],
        });
      } finally {
        setProjectChatBusy(false);
      }
      return;
    }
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
            sessionId: projectChatSessionId || undefined,
            target: projectChatTarget,
            retry: retrying,
          }),
        },
        (event) => {
          if (!active.current) return;
          if (event.type === "intent" && event.agentLabel)
            setProjectChatPendingLabel(event.agentLabel);
          updateChatProcess(projectProcessRef, setProjectProcessSteps, event);
          if (event.type === "delta" && event.text)
            setProjectLiveReply((current) => current + event.text);
          if (event.type === "delta_reset") setProjectLiveReply("");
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
      if (projectChatSessionId) void refreshCreativeSessions().catch(() => undefined);
    }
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
    projectLiveReply,
    projectProcessSteps,
    setProjectProcessSteps,
    projectChatPendingLabel,
    aiEditTarget,
    setAIEditTarget,
    aiEditField,
    aiEditCandidate,
    setAIEditCandidate,
    openAIEdit,
    selectAIEditField,
    applyAIEditCandidate,
    sendProjectChat,
    startProjectSession,
    openProjectAssistant,
  };
}
export type ProjectAssistant = ReturnType<typeof useProjectAssistant>;
