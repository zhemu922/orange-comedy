"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { EpisodeRecord } from "@/lib/types";
import { BookOpen, Pencil, WandSparkles } from "lucide-react";
import { useRef, useState } from "react";

type EpisodeDetailDrawerProps = {
  episode: EpisodeRecord;
  script: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: () => void;
  onStartAIEdit: (request: AIEditRequest) => void;
  onRestoreFocus: () => void;
};

export function EpisodeDetailDrawer({
  episode,
  script,
  open,
  onOpenChange,
  onEdit,
  onStartAIEdit,
  onRestoreFocus,
}: EpisodeDetailDrawerProps) {
  const [view, setView] = useState(script.trim() ? "script" : "outline");
  const pendingAction = useRef<(() => void) | null>(null);
  const title = `第 ${episode.number} 集 · ${episode.title}`;

  function closeWithAction(action: () => void) {
    pendingAction.current = action;
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="episode-detail-drawer"
        overlayClassName="episode-detail-overlay"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Finish dismissing this modal before transferring focus to the AI drawer or editor.
          const action = pendingAction.current;
          pendingAction.current = null;
          if (action) action();
          else onRestoreFocus();
        }}
      >
        <header className="episode-detail-heading">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>查看分集内容，或使用 AI 调整当前内容。</DialogDescription>
        </header>
        <Tabs value={view} onValueChange={setView} className="episode-detail-tabs">
          <TabsList className="episode-detail-nav" aria-label="分集详情内容">
            <TabsTrigger value="script">剧本正文</TabsTrigger>
            <TabsTrigger value="outline">分集大纲</TabsTrigger>
          </TabsList>
          <div className="episode-detail-scroll">
            <TabsContent value="script" className="episode-detail-panel">
              {script !== episode.script && (
                <p className="episode-detail-draft-note">
                  当前显示尚未保存的剧本草稿，可进入编辑后保存。
                </p>
              )}
              {script.trim() ? (
                <div className="episode-detail-script">{script}</div>
              ) : (
                <div className="episode-detail-empty">
                  <BookOpen size={24} aria-hidden="true" />
                  <p>本集还没有剧本正文</p>
                  <span>可以使用 AI 起草，或进入编辑手动编写。</span>
                </div>
              )}
            </TabsContent>
            <TabsContent value="outline" className="episode-detail-panel">
              <section className="episode-detail-plot" aria-label="本集剧情">
                <h3>本集剧情</h3>
                <p>{episode.outline.trim() || "本集大纲尚未生成。"}</p>
              </section>
              <dl className="episode-detail-beats">
                <div>
                  <dt>开场钩子</dt>
                  <dd>{episode.hook.trim() || "尚未补充"}</dd>
                </div>
                <div>
                  <dt>伏笔与回收</dt>
                  <dd>{episode.foreshadowing?.trim() || "尚未补充"}</dd>
                </div>
                <div>
                  <dt>集尾悬念</dt>
                  <dd>{episode.cliffhanger.trim() || "尚未补充"}</dd>
                </div>
              </dl>
            </TabsContent>
          </div>
        </Tabs>
        <footer className="episode-detail-actions">
          <Button variant="outline" onClick={() => closeWithAction(onEdit)}>
            <Pencil size={14} aria-hidden="true" />
            手动编辑
          </Button>
          <Button
            variant="default"
            onClick={() =>
              closeWithAction(() =>
                onStartAIEdit({ kind: "episode", assetId: episode.id, title, field: view }),
              )
            }
          >
            <WandSparkles size={14} aria-hidden="true" />
            {view === "outline" ? "AI 调整大纲" : script.trim() ? "AI 调整剧本" : "AI 起草剧本"}
          </Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
