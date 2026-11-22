"use client";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { useState } from "react";

import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  UserRound,
  Workflow,
  AlertCircle,
} from "lucide-react";
import type { ProjectChatRecord } from "@/lib/types";
import type {
  ChatMessage,
  ChatProcessStep,
  CreationPlan,
  CreativeResearchData,
} from "@/components/studio-types";

export function ChatProcessPanel({ steps, busy }: { steps: ChatProcessStep[]; busy: boolean }) {
  const [manualOpen, setManualOpen] = useState(false);
  if (!steps.length && !busy) return null;
  return (
    <Collapsible
      className="chat-process-panel"
      open={busy || manualOpen}
      onOpenChange={setManualOpen}
      aria-label="这条消息的 AI 执行过程"
      aria-live="polite"
    >
      <CollapsibleTrigger className="chat-process-heading">
        <span>
          <Workflow size={14} /> 执行过程
        </span>
        <small>{busy ? "步骤实时推送" : "本轮已完成"} · SSE</small>
        <ChevronRight size={13} />
      </CollapsibleTrigger>
      <div className="chat-process-steps">
        {steps.map((step) => {
          const StatusIcon =
            step.status === "failed"
              ? AlertCircle
              : step.status === "running"
                ? LoaderCircle
                : CheckCircle2;
          return (
            <div className={`chat-process-step is-${step.status}`} key={step.id}>
              <span className="chat-process-icon">
                <StatusIcon size={14} className={step.status === "running" ? "spin" : ""} />
              </span>
              <div className="chat-process-copy">
                <b>{step.title}</b>
                <p>{step.detail}</p>
              </div>
              {step.toolName && <code>{step.toolName}</code>}
            </div>
          );
        })}
      </div>
    </Collapsible>
  );
}

function CreationPlanCard({ plan }: { plan: CreationPlan }) {
  return (
    <article className="creation-plan-card">
      <div className="creation-plan-heading">
        <span>
          <BookOpen size={14} /> 故事方案
        </span>
        <small>可继续对话调整</small>
      </div>
      <h3>{plan.title || "暂定剧名"}</h3>
      <p>{plan.direction || "继续对话，逐步确认故事方向。"}</p>
      <div className="creation-plan-tags">
        {plan.genre && <span>{plan.genre}</span>}
        {plan.episodeCount > 0 && <span>{plan.episodeCount} 集</span>}
        {plan.targetDuration > 0 && <span>每集约 {formatDuration(plan.targetDuration)}</span>}
        {plan.aspectRatio && <span>{plan.aspectRatio}</span>}
      </div>
      <div className="creation-plan-details">
        {plan.tone && (
          <p>
            <b>情绪节奏</b>
            {plan.tone}
          </p>
        )}
        {plan.visualStyle && (
          <p>
            <b>视觉方向</b>
            {plan.visualStyle}
          </p>
        )}
      </div>
    </article>
  );
}

function chatTextNodes(text: string, research?: CreativeResearchData) {
  return text.split(/(〔原文\d+〕|https?:\/\/[^\s]+)/g).map((part, index) => {
    const reference = part.match(/^〔原文(\d+)〕$/);
    if (reference) {
      const number = Number(reference[1]);
      const source = research?.results[number - 1];
      if (!source) return part;
      return (
        <a
          className="creative-chat-inline-source"
          href={source.url}
          key={`source-${index}`}
          target="_blank"
          rel="noreferrer"
          title={`打开原文：${source.title}`}
          aria-label={`打开原文：${source.title}`}
        >
          原文{number}
        </a>
      );
    }
    if (!/^https?:\/\//i.test(part)) return part;
    try {
      const url = new URL(part);
      if (url.protocol !== "http:" && url.protocol !== "https:") return part;
      return (
        <a href={url.toString()} key={`url-${index}`} target="_blank" rel="noreferrer">
          {part}
        </a>
      );
    } catch {
      return part;
    }
  });
}

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  if (total >= 60 && total % 60 === 0) return `${total / 60} 分钟`;
  if (total >= 60) return `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
  return `${total} 秒`;
}

function CreativeResearchLinks({ data }: { data: CreativeResearchData }) {
  const seen = new Set<string>();
  const links = [
    ...data.results.slice(0, 5).map((item) => ({ title: item.title, url: item.url })),
    ...(data.sourceLinks ?? []).map((source) => ({ title: source.label, url: source.url })),
  ].filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
  if (!links.length) return null;
  return (
    <span className="creative-chat-source-links" aria-label="原文来源">
      {links.map((item, index) => (
        <a
          href={item.url}
          key={`${item.url}-${index}`}
          target="_blank"
          rel="noreferrer"
          title={`打开原文：${item.title}`}
          aria-label={`打开原文：${item.title}`}
        >
          <ExternalLink size={11} /> 原文{links.length > 1 ? index + 1 : ""}
        </a>
      ))}
    </span>
  );
}

export function CreativeChatBubble({
  item,
  onQuickReply,
  disabled = false,
}: {
  item: ChatMessage;
  onQuickReply?: (message: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`creative-chat-message ${item.role}`}>
      <span className="creative-chat-avatar">
        {item.role === "assistant" ? <Bot size={14} /> : <UserRound size={14} />}
      </span>
      <div className="creative-chat-content">
        <small>{item.role === "assistant" ? (item.agentLabel ?? "故事架构 Agent") : "你"}</small>
        <p>
          {chatTextNodes(item.text, item.research)}
          {item.research && !item.text.includes("〔原文") && (
            <CreativeResearchLinks data={item.research} />
          )}
        </p>
        {item.plan && <CreationPlanCard plan={item.plan} />}
        {item.quickReplies?.length && onQuickReply ? (
          <div className="creative-chat-suggestions" aria-label="快捷回复">
            {item.quickReplies.map((reply, index) => {
              const isPrimary = index === 0 && /确认|开始/.test(reply);

              return (
                <Button
                  variant={isPrimary ? "default" : "outline"}
                  size="sm"
                  type="button"
                  key={`${reply}-${index}`}
                  disabled={disabled}
                  className={isPrimary ? "is-primary" : ""}
                  onClick={() => onQuickReply(reply)}
                >
                  {reply}
                  <ArrowRight size={12} />
                </Button>
              );
            })}
          </div>
        ) : null}
        {item.processSteps?.length ? (
          <ChatProcessPanel steps={item.processSteps} busy={false} />
        ) : null}
      </div>
    </div>
  );
}

export function restoreChatMessages(messages: ProjectChatRecord[]): ChatMessage[] {
  return messages.map((message) => {
    const metadata = message.metadata ?? {};
    const target = typeof metadata.target === "string" ? metadata.target : undefined;
    const candidate =
      typeof metadata.candidate === "string" && typeof metadata.candidateField === "string"
        ? {
            field: metadata.candidateField,
            value: metadata.candidate,
            notes:
              typeof metadata.candidateNotes === "string"
                ? metadata.candidateNotes
                : "已生成修改候选。",
          }
        : undefined;
    return {
      role: message.role,
      text: message.text,
      ...(target ? { target } : {}),
      ...(candidate ? { candidate } : {}),
      ...(Array.isArray(metadata.processSteps)
        ? { processSteps: metadata.processSteps as ChatProcessStep[] }
        : {}),
      ...(metadata.research && typeof metadata.research === "object"
        ? { research: metadata.research as CreativeResearchData }
        : {}),
      ...(metadata.plan && typeof metadata.plan === "object"
        ? { plan: metadata.plan as CreationPlan }
        : {}),
      ...(Array.isArray(metadata.quickReplies)
        ? { quickReplies: metadata.quickReplies as string[] }
        : {}),
      ...(typeof metadata.agentLabel === "string" ? { agentLabel: metadata.agentLabel } : {}),
    };
  });
}
