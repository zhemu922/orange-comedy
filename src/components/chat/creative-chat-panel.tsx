"use client";

import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useEffect, useRef, useState } from "react";
import { Bot, Check, LoaderCircle, Sparkles, X } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";
import SelectField from "@/components/ui/select-field";
import { ChatProcessPanel } from "@/components/chat/chat-message";
import { AgentEventItem, WorkflowIcon } from "@/components/chat/agent-event-item";
import {
  OrangeChatComposer,
  OrangeChatProvider,
  OrangeChatShell,
  OrangeChatThread,
} from "@/components/chat/assistant-chat-surface";
import type {
  AIEditCandidate,
  AIEditRequest,
  AIEditTarget,
  ChatMessage,
  ChatProcessStep,
} from "@/components/chat/chat-types";
import type { ChatModelOption } from "@/components/chat/use-chat-model-options";

export function CreativeChatPanel({
  bundle,
  chat,
  processSteps,
  liveReply,
  pendingLabel,
  chatInput,
  onChatInputChange,
  onSendChat,
  chatBusy,
  target,
  onClose,
  aiEditTarget,
  aiEditField,
  onAIEditFieldChange,
  aiEditCandidate,
  onAIEditCandidateChange,
  onApplyAIEdit,
  onExitAIEdit,
  onSelectEditTarget,
  revisionModelId = "",
  onRevisionModelChange,
}: {
  bundle: ProjectBundle;
  chat: ChatMessage[];
  processSteps: ChatProcessStep[];
  liveReply: string;
  pendingLabel: string;
  chatInput: string;
  onChatInputChange: (value: string) => void;
  onSendChat: (message?: string) => void;
  chatBusy: boolean;
  target: string;
  onClose: () => void;
  aiEditTarget: AIEditTarget | null;
  aiEditField: string;
  onAIEditFieldChange: (field: string) => void;
  aiEditCandidate: AIEditCandidate | null;
  onAIEditCandidateChange: (value: string) => void;
  onApplyAIEdit: () => void;
  onExitAIEdit: () => void;
  onSelectEditTarget: (target: AIEditRequest) => void;
  revisionModelId?: string;
  onRevisionModelChange?: (modelId: string, option: ChatModelOption | null) => void;
}) {
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const editTargets: AIEditRequest[] = [
    { kind: "storyBible", assetId: bundle.id, title: "故事大纲" },
    ...bundle.episodes.map((episode) => ({
      kind: "episode" as const,
      assetId: episode.id,
      title: `第 ${episode.number} 集 · ${episode.title}`,
      field: "script",
    })),
    ...bundle.characters.map((character) => ({
      kind: "character" as const,
      assetId: character.id,
      title: `人物 · ${character.name}`,
    })),
    ...bundle.shots.map((shot) => ({
      kind: "shot" as const,
      assetId: shot.id,
      title: `分镜 · ${bundle.episodes.find((episode) => episode.id === shot.episodeId)?.number ?? ""}集 / 镜头${shot.number}`,
    })),
  ];
  const job = bundle.jobs[0];
  const agentEvents = bundle.jobs
    .flatMap((item) => item.events.map((event) => ({ ...event, jobStatus: item.status })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const activeJobs = bundle.jobs.filter(
    (item) => item.status === "running" || item.status === "queued",
  );
  const latestAgentEventId = agentEvents[0]?.id ?? "";
  const latestAgentEventStatus = agentEvents[0]?.status ?? "";
  useEffect(() => {
    if (followRef.current) threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [
    activeJobs.length,
    latestAgentEventId,
    latestAgentEventStatus,
    chat.length,
    liveReply.length,
    processSteps.length,
  ]);
  const editFieldLabel =
    aiEditTarget?.fields.find((field) => field.key === aiEditField)?.label ?? "所选内容";
  const minSendLength = aiEditTarget ? 4 : 2;

  return (
    <section className="creative-command-center project-dialogue">
      <header className="creative-command-head">
        <div className="project-dialogue-title">
          <h2 id="project-ai-title">{aiEditTarget ? `调整 · ${editFieldLabel}` : "项目对话"}</h2>
          <p>
            {aiEditTarget
              ? "说清想改什么，先看候选稿再决定是否应用。"
              : "讨论创作方向；修改具体内容时，从页面字段旁的 AI 调整进入。"}
          </p>
        </div>
        <div className="creative-command-head-actions">
          {(job?.status === "running" || job?.status === "queued" || job?.status === "failed") && (
            <span className={`creative-status ${job.status === "failed" ? "is-error" : ""}`}>
              <i />
              {job.status === "running"
                ? "AI 正在创作"
                : job.status === "failed"
                  ? "需要处理"
                  : "排队中"}
            </span>
          )}
          {aiEditTarget ? (
            <Button
              variant="ghost"
              size="sm"
              type="button"
              className="ai-edit-exit"
              onClick={onExitAIEdit}
              disabled={chatBusy}
              aria-label="退出局部调整"
            >
              退出调整
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="icon-button project-ai-close"
            onClick={onClose}
            aria-label="关闭项目对话"
          >
            <X size={17} />
          </Button>
        </div>
      </header>
      {aiEditTarget ? (
        <div className="ai-edit-context">
          <div className="ai-edit-scope" role="group" aria-label="调整范围">
            <SelectField
              label="调整对象"
              contentClassName="project-chat-target-options"
              value={`${aiEditTarget.kind}:${aiEditTarget.assetId}`}
              options={editTargets.map((item) => ({
                value: `${item.kind}:${item.assetId}`,
                label: item.title,
              }))}
              onChange={(value) => {
                const selected = editTargets.find(
                  (item) => `${item.kind}:${item.assetId}` === value,
                );
                if (selected) onSelectEditTarget(selected);
              }}
              disabled={chatBusy}
            />
            <SelectField
              label="修改字段"
              contentClassName="ai-edit-field-options"
              value={aiEditField}
              options={aiEditTarget.fields.map((field) => ({
                value: field.key,
                label: field.label,
              }))}
              onChange={onAIEditFieldChange}
              disabled={chatBusy}
            />
          </div>
          <Collapsible className="ai-edit-source">
            <CollapsibleTrigger>查看原文 · {target}</CollapsibleTrigger>
            <p>
              {aiEditTarget.fields.find((field) => field.key === aiEditField)?.value ||
                "当前字段暂无内容，AI 会根据项目上下文补写。"}
            </p>
          </Collapsible>
        </div>
      ) : null}
      <OrangeChatProvider
        chat={chat}
        chatBusy={chatBusy}
        onSendChat={onSendChat}
        minSendLength={minSendLength}
      >
        <div className="creative-command-body">
          <OrangeChatShell>
            <OrangeChatThread
              className={aiEditTarget ? "ai-edit-thread" : undefined}
              threadRef={threadRef}
              onQuickReply={onSendChat}
              disabled={chatBusy}
              onScroll={(event) => {
                const node = event.currentTarget;
                followRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64;
              }}
              autoScroll
              showScrollToBottom={!aiEditTarget || chat.length > 0}
              empty={
                chat.length ? undefined : (
                  <div className={`creative-chat-empty${aiEditTarget ? " ai-edit-empty" : ""}`}>
                    {aiEditTarget ? (
                      <>
                        <Sparkles size={20} aria-hidden="true" />
                        <b>调整「{editFieldLabel}」</b>
                        <span>在下方写下修改要求，生成候选后再决定是否应用。</span>
                      </>
                    ) : (
                      <>
                        <Bot size={22} aria-hidden="true" />
                        <b>还没有对话</b>
                        <span>可以先问：这个故事的主角应该有什么秘密？</span>
                      </>
                    )}
                  </div>
                )
              }
            >
              {!aiEditTarget && (agentEvents.length > 0 || activeJobs.length > 0) && (
                <Collapsible className="project-agent-activity" defaultOpen={activeJobs.length > 0}>
                  <CollapsibleTrigger className="project-agent-activity-trigger">
                    <span>
                      <WorkflowIcon events={agentEvents} />
                      Agent 调用记录
                    </span>
                    <small>
                      {agentEvents.length > 12
                        ? `最近 12 条 · 共 ${agentEvents.length} 条`
                        : agentEvents.length > 0
                          ? `${agentEvents.length} 条`
                          : "等待事件"}
                    </small>
                  </CollapsibleTrigger>
                  <div className="project-agent-event-list">
                    {agentEvents.length > 0 ? (
                      agentEvents
                        .slice(0, 12)
                        .map((event) => <AgentEventItem key={event.id} event={event} />)
                    ) : (
                      <article className="project-agent-event project-agent-event-pending">
                        <span className="project-agent-event-icon" aria-hidden="true">
                          <LoaderCircle size={13} className="spin" />
                        </span>
                        <div className="project-agent-event-copy">
                          <div className="project-agent-event-detail">
                            {activeJobs.some((item) => item.status === "running")
                              ? "任务已启动，正在等待 Agent 调用事件…"
                              : "任务已排队，等待 Agent 开始处理…"}
                          </div>
                        </div>
                      </article>
                    )}
                  </div>
                </Collapsible>
              )}
              {chatBusy && (
                <div className="creative-chat-message assistant is-pending">
                  <span className="creative-chat-avatar">
                    <Bot size={14} />
                  </span>
                  <div className="creative-chat-content">
                    <small>{pendingLabel}</small>
                    <p className={liveReply ? "chat-live-reply" : "chat-thinking"}>
                      {liveReply || "正在读取项目上下文并连接文本模型…"}
                      <i className="chat-live-caret" />
                    </p>
                    <ChatProcessPanel steps={processSteps} busy />
                  </div>
                </div>
              )}
            </OrangeChatThread>
            {aiEditCandidate && (
              <section className="ai-edit-candidate">
                <div>
                  <div>
                    <b>
                      修改候选 ·{" "}
                      {
                        aiEditTarget?.fields.find((field) => field.key === aiEditCandidate.field)
                          ?.label
                      }
                    </b>
                    <small>{aiEditCandidate.notes}</small>
                  </div>
                  <Button
                    variant="link"
                    type="button"
                    className="text-action"
                    onClick={() =>
                      onAIEditCandidateChange(
                        aiEditTarget?.fields.find((field) => field.key === aiEditCandidate.field)
                          ?.value ?? "",
                      )
                    }
                  >
                    恢复原文
                  </Button>
                </div>
                <Textarea
                  value={aiEditCandidate.value}
                  onChange={(event) => onAIEditCandidateChange(event.target.value)}
                  aria-label="AI 修改候选"
                />
                <div>
                  <span>检查并可继续手动修改，确认后会保存到项目。</span>
                  <Button
                    variant="default"
                    size="sm"
                    type="button"
                    onClick={onApplyAIEdit}
                    disabled={
                      chatBusy ||
                      bundle.jobs.some(
                        (item) => item.status === "running" || item.status === "queued",
                      ) ||
                      !aiEditCandidate.value.trim()
                    }
                  >
                    <Check size={13} />
                    应用并保存
                  </Button>
                </div>
              </section>
            )}
            <OrangeChatComposer
              chatInput={chatInput}
              onChatInputChange={onChatInputChange}
              chatBusy={chatBusy}
              aiEditTarget={aiEditTarget}
              aiEditField={aiEditField}
              minLength={minSendLength}
              sendLabel={aiEditTarget ? "生成修改候选" : "发送讨论"}
              modelId={revisionModelId}
              onModelIdChange={(id, option) => onRevisionModelChange?.(id, option)}
              showModelPicker={Boolean(aiEditTarget)}
            />
          </OrangeChatShell>
        </div>
      </OrangeChatProvider>
    </section>
  );
}
