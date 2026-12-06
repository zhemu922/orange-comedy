"use client";
import { Button } from "@/components/ui/button";

import { ChatProcessPanel } from "@/components/chat/chat-message";
import {
  OrangeChatComposer,
  OrangeChatProvider,
  OrangeChatShell,
  OrangeChatThread,
} from "@/components/chat/assistant-chat-surface";
import type { ChatMessage, ChatProcessStep } from "@/components/chat/chat-types";
import { ArrowLeft, Bot, MessageCircle, Search } from "lucide-react";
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
      <OrangeChatProvider chat={chat} chatBusy={chatBusy} onSendChat={onSendChat} minSendLength={2}>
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
          <OrangeChatShell>
            <OrangeChatThread
              className={chat.length <= 1 ? "is-welcome-state" : undefined}
              threadRef={threadRef}
              onQuickReply={onSendChat}
              disabled={chatBusy}
            >
              {chatBusy ? (
                <div className="creative-chat-message assistant is-pending">
                  <span className="creative-chat-avatar">
                    <Bot size={14} />
                  </span>
                  <div className="creative-chat-content">
                    <small>{pendingLabel}</small>
                    <p className={liveReply ? "chat-live-reply" : "chat-thinking"}>
                      {liveReply ||
                        (pendingLabel === "选题检索"
                          ? "正在检索公开选题资料…"
                          : "正在连接文本模型…")}
                      <i className="chat-live-caret" />
                    </p>
                    <ChatProcessPanel steps={processSteps} busy />
                  </div>
                </div>
              ) : null}
            </OrangeChatThread>
            <OrangeChatComposer
              chatInput={chatInput}
              onChatInputChange={onChatInputChange}
              chatBusy={chatBusy}
              placeholder="说说你的灵感，或输入“搜索热门短剧 / 小说题材”找创作方向…"
              minLength={2}
              sendLabel="发送"
              showModelPicker={false}
            />
          </OrangeChatShell>
        </div>
      </OrangeChatProvider>
    </div>
  );
}
