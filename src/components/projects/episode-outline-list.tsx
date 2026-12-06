"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EpisodeRecord } from "@/lib/types";
import { BookOpen, ChevronRight, Search, X } from "lucide-react";
import { useRef, useState } from "react";
import { EpisodeDetailDrawer } from "./episode-detail-drawer";

type EpisodeOutlineListProps = {
  episodes: EpisodeRecord[];
  scriptDrafts: Record<string, string>;
  onSelectEpisode: (id: string) => void;
  onStartAIEdit: (request: AIEditRequest) => void;
};

export function EpisodeOutlineList({
  episodes,
  scriptDrafts,
  onSelectEpisode,
  onStartAIEdit,
}: EpisodeOutlineListProps) {
  const [query, setQuery] = useState("");
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const selectedEpisode = episodes.find((episode) => episode.id === selectedEpisodeId);
  const search = query.trim().toLocaleLowerCase();
  const visibleEpisodes = [...episodes]
    .sort((a, b) => a.number - b.number)
    .filter((episode) =>
      [
        String(episode.number),
        `第${episode.number}集`,
        `第 ${episode.number} 集`,
        episode.title,
        episode.outline,
        episode.hook,
        episode.foreshadowing,
        episode.cliffhanger,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search),
    );

  return (
    <section className="episode-outlines" aria-label="分集大纲">
      <div className="episode-outlines-chrome">
        {episodes.length ? (
          <div className="episode-outlines-toolbar">
            <div className="episode-outlines-search">
              <Search size={14} aria-hidden="true" />
              <Input
                type="search"
                aria-label="搜索分集大纲"
                placeholder="搜索集数、标题或剧情"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query ? (
                <Button
                  unstyled
                  type="button"
                  className="episode-outlines-search-clear"
                  aria-label="清空关键字"
                  onClick={() => setQuery("")}
                >
                  <X size={12} aria-hidden="true" />
                </Button>
              ) : null}
            </div>
            {search ? (
              <div className="episode-outlines-results" role="status">
                <span>找到 {visibleEpisodes.length} 集</span>
                <Button variant="ghost" size="sm" type="button" onClick={() => setQuery("")}>
                  清除搜索
                </Button>
              </div>
            ) : (
              <span className="episode-outlines-count">共 {episodes.length} 集</span>
            )}
          </div>
        ) : (
          <p className="episode-outlines-empty-hint">完成故事大纲后，分集会显示在这里。</p>
        )}
      </div>

      <div className="episode-outlines-body">
        {episodes.length ? (
          visibleEpisodes.length ? (
            <ol className="episode-outlines-list" aria-label="分集大纲列表">
              {visibleEpisodes.map((episode) => (
                <li key={episode.id}>
                  <Button
                    unstyled
                    className="episode-outlines-trigger"
                    aria-label={`第 ${episode.number} 集 · ${episode.title}`}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      triggerRef.current = event.currentTarget;
                      setSelectedEpisodeId(episode.id);
                      setDetailOpen(true);
                    }}
                  >
                    <span className="episode-outlines-number">第 {episode.number} 集</span>
                    <span className="episode-outlines-name" title={episode.title}>
                      {episode.title}
                    </span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="episode-outlines-empty">
              <Search size={20} aria-hidden="true" />
              <p>没有找到相关分集，试试其他关键词。</p>
            </div>
          )
        ) : (
          <div className="empty-panel">
            <BookOpen size={20} aria-hidden="true" />
            完成故事大纲创作后，分集内容会按顺序显示在这里。
          </div>
        )}
      </div>

      {selectedEpisode && (
        <EpisodeDetailDrawer
          key={selectedEpisode.id}
          episode={selectedEpisode}
          script={scriptDrafts[selectedEpisode.id] ?? selectedEpisode.script}
          open={detailOpen}
          onOpenChange={setDetailOpen}
          onEdit={() => onSelectEpisode(selectedEpisode.id)}
          onStartAIEdit={onStartAIEdit}
          onRestoreFocus={() => triggerRef.current?.focus()}
        />
      )}
    </section>
  );
}
