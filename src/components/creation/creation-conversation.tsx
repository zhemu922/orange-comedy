"use client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { ChatProcessPanel, CreativeChatBubble } from "@/components/chat/chat-message";
import type { ChatMessage, ChatProcessStep } from "@/components/chat/chat-types";
import { ArrowLeft, Bot, MessageCircle, Search, Send } from "lucide-react";
import { useEffect, useRef } from "react";

export function CreationConversationWorkspace({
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
          <ArrowLeft size={15} /> 返回会话列表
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
