"use client";
import { formatDuration } from "@/lib/display-format";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { useState, type ReactNode } from "react";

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
import type {
  ChatMessage,
  ChatProcessStep,
  CreationPlan,
  CreativeResearchData,
} from "@/components/chat/chat-types";

function processStatusLabel(status: ChatProcessStep["status"]) {
  if (status === "failed") return "失败";
  if (status === "running") return "执行中";
  return "已完成";
}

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
        <span className="chat-process-heading-label">
          <Workflow size={13} aria-hidden="true" />
          执行过程
        </span>
        <small>{busy ? "进行中" : "已完成"}</small>
        <ChevronRight size={12} aria-hidden="true" />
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
              <span className="chat-process-icon" aria-hidden="true">
                <StatusIcon size={13} className={step.status === "running" ? "spin" : ""} />
              </span>
              <div className="chat-process-copy">
                <div className="chat-process-title-row">
                  <b>{step.title}</b>
                  {step.toolName ? (
                    <span className="chat-process-kind">{step.toolName}</span>
                  ) : null}
                </div>
                {step.detail ? <div className="chat-process-detail">{step.detail}</div> : null}
                <div className="chat-process-status">
                  <strong>{processStatusLabel(step.status)}</strong>
                </div>
              </div>
            </div>
          );
        })}
        {busy && !steps.some((step) => step.status === "running") ? (
          <div className="chat-process-waiting">等待下一步工具结果…</div>
        ) : null}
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
  body,
}: {
  item: ChatMessage;
  onQuickReply?: (message: string) => void;
  disabled?: boolean;
  /** Replace the default text paragraph (e.g. assistant-ui MarkdownText). */
  body?: ReactNode;
}) {
  return (
    <div className={`creative-chat-message ${item.role}`}>
      <span className="creative-chat-avatar">
        {item.role === "assistant" ? <Bot size={14} /> : <UserRound size={14} />}
      </span>
      <div className="creative-chat-content">
        {item.role === "assistant" ? <small>{item.agentLabel ?? "故事架构 Agent"}</small> : null}
        {body ?? (
          <p>
            {chatTextNodes(item.text, item.research)}
            {item.research && !item.text.includes("〔原文") && (
              <CreativeResearchLinks data={item.research} />
            )}
          </p>
        )}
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
