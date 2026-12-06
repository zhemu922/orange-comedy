"use client";

import type { AIEditCandidate, AIEditRequest } from "@/components/chat/chat-types";
import { parseChatModelOptionId } from "@/components/chat/composer-modality";
import { api } from "@/components/client-api";
import type { CharacterRecord, ProjectBundle, ShotRecord } from "@/lib/types";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { applyCreativeStreamEvent } from "@/components/chat/stream-turn";
import { streamApi } from "@/components/chat/stream";
import { aiEditableFields } from "../project-edit-fields";
import type { ProjectAssets } from "./use-project-assets";
import type { ProjectAssistantState } from "./use-project-assistant-state";

export function useProjectFieldRevision(
  bundle: ProjectBundle | null,
  assets: ProjectAssets,
  scriptDrafts: Record<string, string>,
  setScriptDrafts: (
    updater: Record<string, string> | ((current: Record<string, string>) => Record<string, string>),
  ) => void,
  loadProject: (id: string) => Promise<unknown>,
  setBusy: (value: string) => void,
  activeJobId: string | null | undefined,
  state: ProjectAssistantState,
) {
  const { saveStoryBible, saveCharacter, saveShot } = assets;
  const { setError, setNotice } = useWorkspace();
  const {
    projectChat,
    setProjectChat,
    setProjectChatOpen,
    setProjectChatTarget,
    setProjectChatInput,
    setProjectChatBusy,
    setProjectLiveReply,
    setProjectProcessSteps,
    setProjectChatPendingLabel,
    projectProcessRef,
    aiEditTarget,
    setAIEditTarget,
    aiEditField,
    setAIEditField,
    aiEditCandidate,
    setAIEditCandidate,
  } = state;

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
    }
  }

  async function reviseField(text: string, retrying: boolean) {
    if (!bundle || !aiEditTarget) return;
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
    setProjectChatInput("");
    setProjectChatBusy(true);
    setAIEditCandidate(null);
    setError("");
    projectProcessRef.current = [];
    setProjectProcessSteps(projectProcessRef.current);
    try {
      const currentValue =
        aiEditCandidate?.field === selectedField.key ? aiEditCandidate.value : selectedField.value;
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
            ...(() => {
              const parsed = parseChatModelOptionId(state.revisionModelId);
              if (!parsed || parsed.kind !== "text") return {};
              return { vendorId: parsed.vendorId, modelId: parsed.modelId };
            })(),
          }),
        },
        (event) => {
          applyCreativeStreamEvent(
            projectProcessRef,
            {
              setPendingLabel: setProjectChatPendingLabel,
              setProcessSteps: setProjectProcessSteps,
              setLiveReply: setProjectLiveReply,
            },
            event,
          );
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
          } satisfies AIEditCandidate,
          processSteps: projectProcessRef.current,
          agentLabel: result.agentLabel,
        },
      ]);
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
    } finally {
      setProjectChatBusy(false);
    }
  }

  return {
    openAIEdit,
    selectAIEditField,
    applyAIEditCandidate,
    reviseField,
  };
}
