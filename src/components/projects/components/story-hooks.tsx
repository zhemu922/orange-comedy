"use client";
import { Button } from "@/components/ui/button";

import type { AIEditRequest } from "@/components/chat/chat-types";
import type { ProjectBundle } from "@/lib/types";
import { Pencil, Sparkles, WandSparkles } from "lucide-react";
import { useState } from "react";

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
  const episode = bundle.episodes.find((item) => item.id === activeEpisodeId) ?? bundle.episodes[0];
  return (
    <div className="hooks-workspace">
      {episode ? (
        <>
          <nav className="episode-outline-strip hooks-episode-strip" aria-label="选择分集钩子">
            {bundle.episodes.map((item) => (
              <Button
                unstyled
                variant="default"
                size="default"
                type="button"
                key={item.id}
                className={episode.id === item.id ? "is-active" : ""}
                aria-pressed={episode.id === item.id}
                onClick={() => setActiveEpisodeId(item.id)}
              >
                <span>{String(item.number).padStart(2, "0")}</span>
                <b>{item.title}</b>
              </Button>
            ))}
          </nav>
          <article className="hooks-episode-card">
            <header>
              <span>EP {String(episode.number).padStart(2, "0")}</span>
              <h3>{episode.title}</h3>
              <Button
                variant="link"
                className="text-action"
                onClick={() => onSelectEpisode(episode.id)}
              >
                <Pencil size={13} />
                打开剧本
              </Button>
            </header>
            <div className="hooks-beat-grid">
              <div>
                <small>
                  开场钩子{" "}
                  <Button
                    variant="default"
                    size="default"
                    type="button"
                    onClick={() =>
                      onStartAIEdit({
                        kind: "episode",
                        assetId: episode.id,
                        title: `第 ${episode.number} 集 · 开场钩子`,
                        field: "hook",
                      })
                    }
                  >
                    <WandSparkles size={11} />
                    AI 调整
                  </Button>
                </small>
                <p>{episode.hook || "暂未填写开场钩子"}</p>
              </div>
              <div>
                <small>
                  伏笔与回收{" "}
                  <Button
                    variant="default"
                    size="default"
                    type="button"
                    onClick={() =>
                      onStartAIEdit({
                        kind: "episode",
                        assetId: episode.id,
                        title: `第 ${episode.number} 集 · 伏笔与回收`,
                        field: "foreshadowing",
                      })
                    }
                  >
                    <WandSparkles size={11} />
                    AI 调整
                  </Button>
                </small>
                <p>{episode.foreshadowing || "暂未填写伏笔或回收计划"}</p>
              </div>
              <div>
                <small>
                  集尾悬念{" "}
                  <Button
                    variant="default"
                    size="default"
                    type="button"
                    onClick={() =>
                      onStartAIEdit({
                        kind: "episode",
                        assetId: episode.id,
                        title: `第 ${episode.number} 集 · 集尾悬念`,
                        field: "cliffhanger",
                      })
                    }
                  >
                    <WandSparkles size={11} />
                    AI 调整
                  </Button>
                </small>
                <p>{episode.cliffhanger || "暂未填写集尾悬念"}</p>
              </div>
            </div>
          </article>
        </>
      ) : (
        <div className="empty-panel">
          <Sparkles size={22} />
          完成故事讨论后，按集整理的钩子与伏笔会显示在这里。
        </div>
      )}
    </div>
  );
}
