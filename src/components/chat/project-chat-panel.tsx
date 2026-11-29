"use client";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { useEffect, useRef, useState } from "react";
import { Bot, Check, MessageCircle, Send, X } from "lucide-react";
import type { ProjectBundle } from "@/lib/types";
import SelectField from "@/components/ui/select-field";
import { ChatProcessPanel, CreativeChatBubble } from "@/components/chat/chat-message";
import type {
  AIEditCandidate,
  AIEditRequest,
  AIEditTarget,
  ChatMessage,
  ChatProcessStep,
} from "@/components/chat/chat-types";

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
}) {
  const threadRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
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
  function scrollToLatest() {
    followRef.current = true;
    setShowLatest(false);
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }
  useEffect(() => {
    if (followRef.current) threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
    else setShowLatest(true);
  }, [chat.length, processSteps.length, liveReply.length]);
  return (
    <section className="creative-command-center">
      <div className="creative-command-head">
        <div>
          <span className="eyebrow">
            <MessageCircle size={13} /> AI 创作助手
          </span>
          <h2 id="project-ai-title">{aiEditTarget ? "调整项目内容" : "项目讨论"}</h2>
          <p>
            {aiEditTarget
              ? `当前选中：${target}。生成候选后，点击“应用并保存”更新项目。`
              : "讨论会提供创作建议；需要修改已有内容时，请先选择下方的调整对象。"}
          </p>
        </div>
        <div className="creative-command-head-actions">
          <span
            className={`creative-status ${job?.status === "failed" ? "is-error" : job?.status === "completed" ? "is-ready" : ""}`}
          >
            <i />
            {job?.status === "running"
              ? "AI 正在创作"
              : job?.status === "failed"
                ? "需要处理"
                : job?.status === "completed"
                  ? "本阶段已结束"
                  : "助手待命"}
          </span>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="icon-button project-ai-close"
            onClick={onClose}
            aria-label="关闭 AI 助手"
          >
            <X size={17} />
          </Button>
        </div>
      </div>
      <div className="project-chat-target-picker">
        <SelectField
          label="对话用途"
          value={aiEditTarget ? `${aiEditTarget.kind}:${aiEditTarget.assetId}` : "discussion"}
          options={[
            { value: "discussion", label: "讨论建议" },
            ...editTargets.map((item) => ({
              value: `${item.kind}:${item.assetId}`,
              label: `调整：${item.title}`,
            })),
          ]}
          onChange={(value) => {
            if (chatBusy) return;
            if (value === "discussion") onExitAIEdit();
            else {
              const selected = editTargets.find((item) => `${item.kind}:${item.assetId}` === value);
              if (selected) onSelectEditTarget(selected);
            }
          }}
          disabled={chatBusy}
        />
      </div>
      {aiEditTarget && (
        <div className="ai-edit-context">
          <div>
            <span>正在调整</span>
            <b>{aiEditTarget.title}</b>
          </div>
          <SelectField
            label="具体内容"
            value={aiEditField}
            options={aiEditTarget.fields.map((field) => ({ value: field.key, label: field.label }))}
            onChange={onAIEditFieldChange}
            disabled={chatBusy}
          />
          <Button
            variant="default"
            size="default"
            type="button"
            onClick={onExitAIEdit}
            disabled={chatBusy}
            aria-label="退出局部调整"
          >
            退出
          </Button>
          <Collapsible className="ai-edit-source">
            <CollapsibleTrigger>查看当前内容</CollapsibleTrigger>
            <p>
              {aiEditTarget.fields.find((field) => field.key === aiEditField)?.value ||
                "当前字段暂无内容，AI 会根据项目上下文补写。"}
            </p>
          </Collapsible>
        </div>
      )}
      <div className="creative-command-body">
        <div
          className="creative-chat-thread"
          ref={threadRef}
          aria-live="polite"
          onScroll={(event) => {
            const node = event.currentTarget;
            followRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64;
            if (followRef.current) setShowLatest(false);
          }}
        >
          {chat.length ? (
            chat.map((item, index) => (
              <CreativeChatBubble
                item={item}
                key={`${item.role}-${index}`}
                onQuickReply={onSendChat}
                disabled={chatBusy}
              />
            ))
          ) : (
            <div className="creative-chat-empty">
              <Bot size={22} />
              <b>还没有对话</b>
              <span>可以先问：这个故事的主角应该有什么秘密？</span>
            </div>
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
        </div>
        {showLatest && (
          <Button variant="ghost" size="sm" onClick={scrollToLatest}>
            查看最新消息
          </Button>
        )}
        {aiEditCandidate && (
          <section className="ai-edit-candidate">
            <div>
              <div>
                <b>
                  修改候选 ·{" "}
                  {aiEditTarget?.fields.find((field) => field.key === aiEditCandidate.field)?.label}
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
        <form
          className="creative-chat-composer"
          onSubmit={(event) => {
            event.preventDefault();
            onSendChat();
          }}
        >
          <div className="creative-chat-input-wrap">
            <Textarea
              autoFocus
              value={chatInput}
              onChange={(event) => onChatInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  onSendChat();
                }
              }}
              placeholder={
                aiEditTarget
                  ? `描述你希望如何调整「${aiEditTarget.fields.find((field) => field.key === aiEditField)?.label ?? "所选内容"}」…`
                  : "讨论人物关系、主线冲突、每集节奏；需要落地修改时先选择调整对象……"
              }
              maxLength={4000}
            />
            <span className="creative-chat-shortcut">Enter 发送 · Shift+Enter 换行</span>
          </div>
          <Button
            variant="default"
            type="submit"
            disabled={chatBusy || chatInput.trim().length < (aiEditTarget ? 4 : 2)}
          >
            <Send size={14} />
            {aiEditTarget ? "生成修改候选" : "发送讨论"}
          </Button>
        </form>
      </div>
    </section>
  );
}
