"use client";

import { Button } from "@/components/ui/button";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import type { CreativeSessionSummary } from "@/lib/types";
import { MessageCircle, Trash2 } from "lucide-react";

export function SidebarSessionLink({
  session,
  active,
  collapsed,
  chatBusy,
  onOpen,
  onDelete,
}: {
  session: CreativeSessionSummary;
  active: boolean;
  collapsed: boolean;
  chatBusy: boolean;
  onOpen: (session: CreativeSessionSummary) => void;
  onDelete: (session: CreativeSessionSummary) => void;
}) {
  return (
    <div className="side-session-row" role="listitem">
      <SidebarHint enabled={collapsed} label={`打开对话：${session.title}`}>
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-session-open ${active ? "side-session-open-active" : ""}`}
          onClick={() => onOpen(session)}
          title={collapsed ? undefined : session.title}
          aria-label={`打开对话：${session.title}`}
        >
          <MessageCircle size={17} aria-hidden="true" />
          <span className="side-session-copy">
            <span>{session.title}</span>
            <small>{session.preview || "暂无消息"}</small>
          </span>
        </Button>
      </SidebarHint>
      <Button
        variant="ghost"
        size="icon"
        className="side-session-delete"
        onClick={() => onDelete(session)}
        disabled={active && chatBusy}
        title={active && chatBusy ? "对话进行中，暂时不能删除" : "删除对话"}
        aria-label={`删除对话：${session.title}`}
      >
        <Trash2 size={13} />
      </Button>
    </div>
  );
}
