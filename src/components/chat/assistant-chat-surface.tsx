"use client";

import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  MessagePrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
} from "@assistant-ui/react";
import { MarkdownTextPrimitive } from "@assistant-ui/react-markdown";
import {
  type ReactNode,
  type Ref,
  type UIEventHandler,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, ChevronDown, Copy, Paperclip, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreativeChatBubble } from "@/components/chat/chat-message";
import { getRevisionPromptSuggestions } from "@/components/chat/revision-prompt-suggestions";
import { readOrangeChatMessage } from "@/components/chat/orange-chat-adapter";
import { useOrangeChatRuntime } from "@/components/chat/use-orange-chat-runtime";
import {
  resolveComposerModality,
  useChatModelOptions,
  type ChatModelOption,
} from "@/components/chat/use-chat-model-options";
import type { AIEditTarget, ChatMessage, ChatModelKind } from "@/components/chat/chat-types";

export function OrangeChatProvider({
  chat,
  chatBusy,
  onSendChat,
  minSendLength = 2,
  children,
}: {
  chat: ChatMessage[];
  chatBusy: boolean;
  onSendChat: (message?: string) => void;
  minSendLength?: number;
  children: ReactNode;
}) {
  const runtime = useOrangeChatRuntime({
    chat,
    chatBusy,
    onSendChat,
    minSendLength,
  });
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}

function OrangeMarkdownText() {
  return (
    <MarkdownTextPrimitive
      smooth
      className="aui-markdown"
      components={{
        a: ({ href, children, ...props }) => (
          <a href={href} target="_blank" rel="noreferrer" {...props}>
            {children}
          </a>
        ),
      }}
    />
  );
}

function OrangeMessageActionBar() {
  const isCopied = useAuiState((state) => state.message.isCopied);
  return (
    <ActionBarPrimitive.Root
      hideWhenRunning
      autohide="not-last"
      autohideFloat="always"
      className="aui-action-bar"
    >
      <ActionBarPrimitive.Copy asChild copiedDuration={1600}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="aui-action-button"
          aria-label={isCopied ? "已复制" : "复制消息"}
        >
          {isCopied ? <Check size={14} /> : <Copy size={14} />}
        </Button>
      </ActionBarPrimitive.Copy>
    </ActionBarPrimitive.Root>
  );
}

function OrangeThreadMessage({
  onQuickReply,
  disabled,
}: {
  onQuickReply: (message?: string) => void;
  disabled: boolean;
}) {
  const role = useAuiState((state) => state.message.role);
  const metadata = useAuiState((state) => state.message.metadata);
  const item = useMemo(() => readOrangeChatMessage(metadata), [metadata]);
  if (!item || (role !== "user" && role !== "assistant")) return null;

  const markdownBody =
    item.role === "assistant" && !item.research ? (
      <div className="aui-message-body">
        <MessagePrimitive.Parts
          components={{
            Text: OrangeMarkdownText,
          }}
        />
      </div>
    ) : undefined;

  return (
    <MessagePrimitive.Root className={`aui-message aui-message-${item.role}`}>
      <CreativeChatBubble
        item={item}
        onQuickReply={onQuickReply}
        disabled={disabled}
        body={markdownBody}
      />
      {item.role === "assistant" ? <OrangeMessageActionBar /> : null}
    </MessagePrimitive.Root>
  );
}

export function OrangeChatShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <ThreadPrimitive.Root className={["assistant-chat-root", className].filter(Boolean).join(" ")}>
      {children}
    </ThreadPrimitive.Root>
  );
}

export function OrangeChatThread({
  className,
  threadRef,
  onScroll,
  empty,
  onQuickReply,
  disabled,
  children,
  autoScroll = false,
  showScrollToBottom = true,
}: {
  className?: string;
  threadRef?: Ref<HTMLDivElement>;
  onScroll?: UIEventHandler<HTMLDivElement>;
  empty?: ReactNode;
  onQuickReply: (message?: string) => void;
  disabled: boolean;
  children?: ReactNode;
  autoScroll?: boolean;
  showScrollToBottom?: boolean;
}) {
  const messageComponents = useMemo(
    () => ({
      Message: function Message() {
        return <OrangeThreadMessage onQuickReply={onQuickReply} disabled={disabled} />;
      },
    }),
    [disabled, onQuickReply],
  );

  return (
    <ThreadPrimitive.Viewport
      className={["creative-chat-thread", "assistant-chat-viewport", className]
        .filter(Boolean)
        .join(" ")}
      ref={threadRef}
      onScroll={onScroll}
      aria-live="polite"
      autoScroll={autoScroll}
      scrollToBottomOnRunStart={autoScroll}
      scrollToBottomOnInitialize={autoScroll}
      scrollToBottomOnThreadSwitch={autoScroll}
    >
      {empty ? <ThreadPrimitive.Empty>{empty}</ThreadPrimitive.Empty> : null}
      <ThreadPrimitive.Messages components={messageComponents} />
      {children}
      {showScrollToBottom ? (
        <ThreadPrimitive.ViewportFooter className="aui-viewport-footer">
          <ThreadPrimitive.ScrollToBottom asChild behavior="smooth">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="aui-scroll-bottom"
              aria-label="滚动到最新消息"
            >
              <ChevronDown size={14} />
              查看最新
            </Button>
          </ThreadPrimitive.ScrollToBottom>
        </ThreadPrimitive.ViewportFooter>
      ) : null}
    </ThreadPrimitive.Viewport>
  );
}

function composerPlaceholder(
  aiEditTarget: AIEditTarget | null,
  kind: ChatModelKind,
  fallback?: string,
) {
  if (fallback) return fallback;
  if (aiEditTarget) return "例如：让表达更清楚，保留原意和已有设定。";
  if (kind === "image") return "描述角色外观、场景构图或三视图要求…";
  if (kind === "video") return "描述镜头运动、节奏、角色动作与环境变化…";
  return "讨论人物关系、主线冲突、每集节奏；需要落地修改时先选择调整对象……";
}

export function OrangeChatComposer({
  chatInput,
  onChatInputChange,
  chatBusy,
  aiEditTarget = null,
  aiEditField = "",
  placeholder,
  minLength = 2,
  sendLabel = "发送",
  modelId = "",
  onModelIdChange,
  showModelPicker = false,
}: {
  chatInput: string;
  onChatInputChange: (value: string) => void;
  chatBusy: boolean;
  aiEditTarget?: AIEditTarget | null;
  aiEditField?: string;
  placeholder?: string;
  minLength?: number;
  sendLabel?: string;
  modelId?: string;
  onModelIdChange?: (modelId: string, option: ChatModelOption | null) => void;
  /** Only show during detail adjustment; free project chat keeps models hidden. */
  showModelPicker?: boolean;
}) {
  const aui = useAui();
  const editorRef = useRef<HTMLDivElement>(null);
  const draftRef = useRef(chatInput);
  // Avoid React state updates while typing — Edge IME is sensitive to re-renders.
  const [sendArmed, setSendArmed] = useState(chatInput.trim().length >= minLength);
  // Field revision always runs on a text model; modality only shapes placeholder copy.
  const editModality = resolveComposerModality(aiEditTarget, aiEditField) ?? "text";
  const pickerKind: ChatModelKind = "text";
  const { options, loading } = useChatModelOptions(showModelPicker, pickerKind);
  const selectedId = options.some((item) => item.id === modelId) ? modelId : (options[0]?.id ?? "");
  const selectedOption = options.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (!showModelPicker || !options.length) return;
    if (modelId && options.some((item) => item.id === modelId)) return;
    const fallback = options[0];
    if (fallback) onModelIdChange?.(fallback.id, fallback);
  }, [modelId, onModelIdChange, options, showModelPicker]);

  // Parent cleared the draft after send — write DOM only then.
  useEffect(() => {
    if (chatInput !== "") return;
    if (draftRef.current === "") return;
    draftRef.current = "";
    aui.composer.setText("");
    setSendArmed(false);
    if (editorRef.current) editorRef.current.innerText = "";
  }, [aui, chatInput]);

  useEffect(() => {
    editorRef.current?.focus({ preventScroll: true });
  }, []);

  function readDraft() {
    return draftRef.current.slice(0, 4000);
  }

  function armSendFromDraft() {
    const ready = readDraft().trim().length >= minLength;
    setSendArmed((current) => (current === ready ? current : ready));
  }

  function sendDraft() {
    const value = readDraft();
    if (chatBusy || value.trim().length < minLength) return;
    draftRef.current = value;
    setSendArmed(true);
    aui.composer.setText(value);
    onChatInputChange(value);
    aui.composer.send();
  }

  return (
    // Plain form — do NOT use ComposerPrimitive.Root.
    // Its mousedown preventDefault breaks Chinese IME candidate clicks in Edge.
    <form
      className={`creative-chat-composer assistant-chat-composer${aiEditTarget ? " ai-edit-composer" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        sendDraft();
      }}
    >
      <div className="creative-chat-input-wrap aui-composer-shell">
        {aiEditTarget ? (
          <div className="ai-edit-editor-head">
            <Label htmlFor="project-ai-prompt">修改要求</Label>
            <small aria-live="polite">最多 4000 字</small>
          </div>
        ) : null}
        <Textarea
          ref={editorRef}
          id={aiEditTarget ? "project-ai-prompt" : undefined}
          name="input"
          className={aiEditTarget ? "ai-edit-prompt" : "aui-composer-input"}
          defaultValue={chatInput}
          rows={3}
          maxLength={4000}
          disabled={chatBusy}
          placeholder={composerPlaceholder(aiEditTarget, editModality, placeholder)}
          // Edge breaks native <textarea> IME on this origin; Textarea is contenteditable.
          onChange={(event) => {
            draftRef.current = event.target.value;
            armSendFromDraft();
          }}
          onKeyDown={(event) => {
            // Never intercept bare Enter — needed for IME commit / newline.
            // Send only via Ctrl/Cmd+Enter or the submit button.
            if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return;
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            event.preventDefault();
            sendDraft();
          }}
        />
        {aiEditTarget && aiEditField ? (
          <div className="ai-edit-guidance">
            <span className="ai-edit-guidance-label">常用方向</span>
            <div className="ai-edit-prompt-suggestions" aria-label="AI 调整示例">
              {getRevisionPromptSuggestions(aiEditField).map((suggestion) => (
                <Button
                  key={suggestion.label}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ai-edit-prompt-suggestion"
                  onClick={() => {
                    const current = readDraft();
                    const next = current.trim()
                      ? `${current.trim()}\n${suggestion.prompt}`
                      : suggestion.prompt;
                    draftRef.current = next;
                    if (editorRef.current) editorRef.current.innerText = next;
                    setSendArmed(next.trim().length >= minLength);
                    aui.composer.setText(next);
                    onChatInputChange(next);
                  }}
                >
                  {suggestion.label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="aui-composer-toolbar">
          <div className="aui-composer-tools">
            {showModelPicker ? (
              options.length ? (
                <Select
                  value={selectedId || undefined}
                  onValueChange={(value) => {
                    const option = options.find((item) => item.id === value) ?? null;
                    onModelIdChange?.(value, option);
                  }}
                  disabled={chatBusy || loading}
                >
                  <SelectTrigger className="aui-revision-model-select" aria-label="选择调整模型">
                    <SelectValue placeholder={loading ? "加载模型…" : "选择模型"}>
                      {selectedOption?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="aui-revision-model-content" align="start">
                    {options.map((option) => (
                      <SelectItem
                        key={option.id}
                        value={option.id}
                        className="aui-revision-model-item"
                        textValue={option.label}
                      >
                        <span className="aui-revision-model-option">
                          <b>{option.label}</b>
                          <small>{option.meta}</small>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <span className="aui-model-empty">
                  {loading ? "加载模型…" : "尚未配置文本模型"}
                </span>
              )
            ) : null}
            {!aiEditTarget ? (
              <button
                type="button"
                className="aui-attach-button"
                disabled
                title="文件上传即将支持"
                aria-label="上传文件（即将支持）"
              >
                <Paperclip size={15} />
              </button>
            ) : null}
            <span className="creative-chat-shortcut">Ctrl+Enter 发送 · Enter 换行</span>
          </div>
          <Button
            variant="default"
            type="submit"
            className={aiEditTarget ? "ai-edit-send" : "aui-composer-send"}
            disabled={chatBusy || !sendArmed}
          >
            <Send size={14} />
            {sendLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
