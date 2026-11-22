"use client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { useEffect, useRef } from "react";
import {
  ArrowLeft,
  Bot,
  Check,
  MessageCircle,
  Search,
  Send,
  Server,
  ShieldCheck,
  Workflow,
  Wrench,
} from "lucide-react";
import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";
import type { ProjectBundle } from "@/lib/types";
import { ChatProcessPanel, CreativeChatBubble } from "@/components/creative-chat-ui";
import type { ChatMessage, ChatProcessStep } from "@/components/studio-types";
import { formatDate, jobLabel } from "@/components/studio-utils";

export function NewProjectForm({
  processSteps,
  pendingLabel,
  onCancel,
  chat,
  chatInput,
  onChatInputChange,
  onSendChat,
  chatBusy,
  liveReply,
}: {
  processSteps: ChatProcessStep[];
  pendingLabel: string;
  onCancel: () => void;
  chat: ChatMessage[];
  chatInput: string;
  onChatInputChange: (value: string) => void;
  onSendChat: (message?: string) => void;
  chatBusy: boolean;
  liveReply: string;
}) {
  const threadRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [chat.length, processSteps.length, liveReply.length]);
  return (
    <div className="new-project-page">
      <div className="new-project-toolbar">
        <div className="new-project-header">
          <div className="eyebrow">
            <span className="eyebrow-mark" /> 新建创作
          </div>
          <h1>
            和 AI 一起，<span>把故事聊清楚。</span>
          </h1>
        </div>
        <Button size="sm" variant="ghost" className="back-link" onClick={onCancel}>
          <ArrowLeft size={15} /> 返回项目
        </Button>
      </div>
      <div className="creation-chat-panel creation-chat-primary">
        <div className="creation-chat-heading">
          <div>
            <span className="eyebrow">
              <MessageCircle size={13} /> 故事创作对话
            </span>
            <b>从灵感开始，逐步确认故事方案</b>
            <small className="creation-chat-guidance">
              题材、人物、集数和视觉方向都会在对话中确认。
            </small>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="creation-chat-tools-note"
            disabled={chatBusy}
            onClick={() =>
              onSendChat("帮我搜索近期热门短剧、网络小说和创作话题，整理适合改编的原创选题。")
            }
          >
            <Search size={14} /> 搜索热门选题
          </Button>
        </div>
        <div
          className={`creative-chat-thread ${chat.length <= 1 ? "is-welcome-state" : ""}`}
          ref={threadRef}
          aria-live="polite"
        >
          {chat.map((item, index) => (
            <CreativeChatBubble
              item={item}
              key={`${item.role}-${index}`}
              onQuickReply={onSendChat}
              disabled={chatBusy}
            />
          ))}
          {chatBusy && (
            <div className="creative-chat-message assistant is-pending">
              <span className="creative-chat-avatar">
                <Bot size={14} />
              </span>
              <div className="creative-chat-content">
                <small>{pendingLabel}</small>
                <p className={liveReply ? "chat-live-reply" : "chat-thinking"}>
                  {liveReply ||
                    (pendingLabel === "选题检索" ? "正在检索公开选题资料…" : "正在连接文本模型…")}
                  <i className="chat-live-caret" />
                </p>
                <ChatProcessPanel steps={processSteps} busy />
              </div>
            </div>
          )}
        </div>
        <form
          className="creative-chat-composer"
          onSubmit={(event) => {
            event.preventDefault();
            onSendChat();
          }}
        >
          <div className="creative-chat-input-wrap">
            <Textarea
              value={chatInput}
              onChange={(event) => onChatInputChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  onSendChat();
                }
              }}
              placeholder="说说你的灵感，或输入“搜索热门短剧 / 小说题材”找创作方向…"
              maxLength={4000}
            />
            <span className="creative-chat-shortcut">Enter 发送 · Shift+Enter 换行</span>
          </div>
          <Button
            variant="default"
            type="submit"
            disabled={chatBusy || chatInput.trim().length < 2}
          >
            <Send size={14} />
            发送
          </Button>
        </form>
      </div>
    </div>
  );
}

export function WorkflowWorkspace({
  bundle,
  skills,
}: {
  bundle: ProjectBundle;
  skills: SkillDefinition[];
}) {
  const job = bundle.jobs[0];
  const events = job?.events ?? [];
  const usedSkills = new Set(events.flatMap((event) => (event.skillId ? [event.skillId] : [])));
  const tools = [...new Set(events.flatMap((event) => (event.toolName ? [event.toolName] : [])))];
  const providers = [
    ...new Set(events.flatMap((event) => (event.provider ? [event.provider] : []))),
  ];
  const skillRows = [
    ...skills.filter((skill) => skill.active || usedSkills.has(skill.id)),
    ...[...usedSkills]
      .filter((id) => !skills.some((skill) => skill.id === id))
      .map((id) => {
        const event = events.find((item) => item.skillId === id);
        return {
          id,
          name: event?.agentName ?? id,
          agent: "历史自定义版本",
          description: "该项目运行时使用的 Skill；技能库配置此后可能已调整。",
          active: false,
        };
      }),
  ];
  return (
    <div className="workflow-workspace">
      <div className="section-heading">
        <div>
          <div className="eyebrow">AGENT RUN TRACE</div>
          <h2>Agent 运行记录</h2>
          <p>这里展示已实际执行的模型调用、Skills、工具和本地写入操作，不是预设的演示轨迹。</p>
        </div>
        <span className={`small-chip ${job?.status === "completed" ? "trace-ready" : ""}`}>
          <Workflow size={14} />
          {job
            ? job.status === "completed"
              ? "已完成"
              : job.status === "failed"
                ? "运行失败"
                : job.status === "running"
                  ? "运行中"
                  : "排队中"
            : "尚未运行"}
        </span>
      </div>
      <section className="trace-summary-grid">
        <article className="trace-summary-card">
          <span>本次 Skill</span>
          <b>
            {usedSkills.size} <small>/ {creativeSkills.length}</small>
          </b>
          <p>{usedSkills.size ? "显示在下方运行轨迹" : "配置模型并启动创作后记录"}</p>
        </article>
        <article className="trace-summary-card">
          <span>本次工具</span>
          <b>{tools.length}</b>
          <p>{tools.slice(0, 2).join(" · ") || "尚无已执行工具"}</p>
        </article>
        <article className="trace-summary-card">
          <span>服务提供商</span>
          <b>{providers.length}</b>
          <p>{providers.join(" · ") || "尚无模型调用记录"}</p>
        </article>
      </section>
      <div className="trace-layout">
        <section className="trace-card">
          <div className="trace-card-heading">
            <div>
              <Bot size={16} />
              <b>Skills 使用情况</b>
            </div>
            <span>当前版本与运行记录</span>
          </div>
          <div className="skill-run-list">
            {skillRows.map((skill, index) => (
              <article className="skill-run-item" key={skill.id}>
                <span className={`skill-step ${usedSkills.has(skill.id) ? "skill-used" : ""}`}>
                  {usedSkills.has(skill.id) ? (
                    <Check size={13} />
                  ) : (
                    String(index + 1).padStart(2, "0")
                  )}
                </span>
                <div>
                  <b>{skill.name}</b>
                  <span>{skill.agent}</span>
                  <p>{skill.description}</p>
                </div>
                <small
                  className={
                    usedSkills.has(skill.id)
                      ? "skill-state-used"
                      : skill.active
                        ? "skill-state-current"
                        : "skill-state-idle"
                  }
                >
                  {usedSkills.has(skill.id) ? "本次已调用" : skill.active ? "当前启用" : "备用版本"}
                </small>
              </article>
            ))}
          </div>
        </section>
        <section className="trace-card">
          <div className="trace-card-heading">
            <div>
              <Wrench size={16} />
              <b>实际工具调用</b>
            </div>
            <span>{events.length} 条日志</span>
          </div>
          {events.length ? (
            <div className="trace-event-list">
              {events
                .slice()
                .reverse()
                .map((event) => (
                  <article className="trace-event" key={event.id}>
                    <span className={`trace-event-dot event-${event.status}`} />
                    <div className="trace-event-content">
                      <div className="trace-event-title">
                        <b>{event.agentName || jobLabel(job)}</b>
                        <time>{formatDate(event.createdAt)}</time>
                      </div>
                      <p>{event.message}</p>
                      <div className="trace-tags">
                        {event.skillId && (
                          <span>
                            <Bot size={11} />
                            {skills.find((skill) => skill.id === event.skillId)?.name ??
                              event.agentName ??
                              event.skillId}
                          </span>
                        )}
                        {event.toolName && (
                          <span>
                            <Wrench size={11} />
                            {event.toolName}
                          </span>
                        )}
                        {event.provider && (
                          <span>
                            <Server size={11} />
                            {event.provider}
                          </span>
                        )}
                      </div>
                      {event.detail && <small>{event.detail}</small>}
                    </div>
                  </article>
                ))}
            </div>
          ) : (
            <div className="trace-empty">
              <Workflow size={22} />
              <b>还没有运行记录</b>
              <span>第一次生成后，这里会展示真实模型请求与数据保存轨迹。</span>
            </div>
          )}
        </section>
      </div>
      <div className="trace-disclaimer">
        <ShieldCheck size={14} />
        <span>
          模型输出由所选服务返回；运行日志记录调用类型和服务，不会记录 API Key 或完整私密提示内容。
        </span>
      </div>
    </div>
  );
}
