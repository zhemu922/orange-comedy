"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { Button } from "@/components/ui/button";
import type { EpisodeRecord, ProjectBundle } from "@/lib/types";
import { Pencil, Sparkles, WandSparkles } from "lucide-react";
import { useState } from "react";

const hookFields: Array<{
  key: "hook" | "foreshadowing" | "cliffhanger";
  label: string;
  empty: string;
}> = [
  {
    key: "hook",
    label: "开场钩子",
    empty: "暂未填写开场钩子",
  },
  {
    key: "foreshadowing",
    label: "伏笔与回收",
    empty: "暂未填写伏笔或回收计划",
  },
  {
    key: "cliffhanger",
    label: "集尾悬念",
    empty: "暂未填写集尾悬念",
  },
];

export function HooksWorkspace({
  bundle,
  onSelectEpisode,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  onSelectEpisode: (id: string) => void;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [activeEpisodeId, setActiveEpisodeId] = useState(bundle.episodes[0]?.id ?? "");
  const episodes = [...bundle.episodes].sort((a, b) => a.number - b.number);
  const episode = episodes.find((item) => item.id === activeEpisodeId) ?? episodes[0];

  return (
    <div className="hooks-workspace">
      {episode ? (
        <div className="hooks-roster-layout">
          <aside className="hooks-roster" aria-label="分集目录">
            <div className="hooks-roster-heading">
              <b>分集目录</b>
              <span>{episodes.length} 集</span>
            </div>
            <ul className="hooks-roster-list">
              {episodes.map((item) => (
                <li key={item.id}>
                  <Button
                    unstyled
                    type="button"
                    className={episode.id === item.id ? "is-active" : ""}
                    aria-current={episode.id === item.id ? "true" : undefined}
                    onClick={() => setActiveEpisodeId(item.id)}
                  >
                    <span className="hooks-roster-index">
                      {String(item.number).padStart(2, "0")}
                    </span>
                    <span className="hooks-roster-copy">
                      <b>{item.title}</b>
                      <small>{summarizeEpisodeHooks(item)}</small>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </aside>

          <div className="hooks-detail-stage">
            <header className="hooks-detail-head">
              <div>
                <span>第 {episode.number} 集</span>
                <h3>{episode.title}</h3>
              </div>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => onSelectEpisode(episode.id)}
              >
                <Pencil size={13} />
                打开剧本
              </Button>
            </header>

            <div className="hooks-detail-scroll">
              {hookFields.map(({ key, label, empty }) => {
                const value = episode[key]?.trim() ?? "";
                return (
                  <article className="hooks-beat-card" key={key}>
                    <header>
                      <h4>{label}</h4>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() =>
                          onStartAIEdit({
                            kind: "episode",
                            assetId: episode.id,
                            title: `第 ${episode.number} 集 · ${label}`,
                            field: key,
                          })
                        }
                      >
                        <WandSparkles size={13} />
                        AI 调整
                      </Button>
                    </header>
                    <p className={value ? undefined : "is-empty"}>{value || empty}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-panel">
          <Sparkles size={22} />
          完成故事讨论后，按集整理的钩子与伏笔会显示在这里。
        </div>
      )}
    </div>
  );
}

function summarizeEpisodeHooks(episode: EpisodeRecord) {
  const filled = hookFields.filter(({ key }) => episode[key]?.trim()).length;
  if (filled === 0) return "尚未填写";
  if (filled === hookFields.length) return "钩子齐全";
  return `已填 ${filled} / ${hookFields.length}`;
}
