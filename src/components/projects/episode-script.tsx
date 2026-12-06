"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AssetRevisionRecord, EpisodeRecord, ProjectBundle } from "@/lib/types";
import {
  Check,
  ChevronRight,
  History as HistoryIcon,
  Pencil,
  Save,
  WandSparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AssetHistoryPanel } from "./asset-history-panel";

export function ScriptWorkspace({
  bundle,
  activeEpisode,
  activeEpisodeId,
  setActiveEpisode,
  draft,
  onDraftChange,
  onSave,
  onRevise,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  isActive: boolean;
  activeEpisode: EpisodeRecord | null;
  activeEpisodeId: string;
  setActiveEpisode: (id: string) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  onSave: (
    episode: EpisodeRecord,
    text: string,
    metadata?: Partial<
      Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">
    >,
  ) => Promise<boolean>;
  onRevise: (
    episode: EpisodeRecord,
    instruction: string,
    currentScript: string,
  ) => Promise<{ script: string; notes: string }>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [revisionDraft, setRevisionDraft] = useState<{ script: string; notes: string } | null>(
    null,
  );
  const [revisionError, setRevisionError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [episodeMetaDraft, setEpisodeMetaDraft] = useState(() =>
    activeEpisode
      ? {
          title: activeEpisode.title,
          hook: activeEpisode.hook,
          outline: activeEpisode.outline,
          foreshadowing: activeEpisode.foreshadowing ?? "",
          cliffhanger: activeEpisode.cliffhanger,
        }
      : { title: "", hook: "", outline: "", foreshadowing: "", cliffhanger: "" },
  );

  useEffect(() => {
    if (!activeEpisode) {
      setEpisodeMetaDraft({
        title: "",
        hook: "",
        outline: "",
        foreshadowing: "",
        cliffhanger: "",
      });
      return;
    }
    setEpisodeMetaDraft({
      title: activeEpisode.title,
      hook: activeEpisode.hook,
      outline: activeEpisode.outline,
      foreshadowing: activeEpisode.foreshadowing ?? "",
      cliffhanger: activeEpisode.cliffhanger,
    });
    setRevisionDraft(null);
    setRevisionError("");
    setInstruction("");
  }, [activeEpisode?.id]);

  const episodes = [...bundle.episodes].sort((a, b) => a.number - b.number);
  const dirty = Boolean(activeEpisode && draft !== activeEpisode.script);
  const metaDirty = Boolean(
    activeEpisode &&
    Object.entries(episodeMetaDraft).some(
      ([key, value]) => value !== activeEpisode[key as keyof EpisodeRecord],
    ),
  );

  async function requestRevision() {
    if (!activeEpisode || instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true);
    setRevisionError("");
    setRevisionDraft(null);
    try {
      setRevisionDraft(await onRevise(activeEpisode, instruction.trim(), draft));
    } catch (error) {
      setRevisionError(error instanceof Error ? error.message : "生成修改稿失败。");
    } finally {
      setRevisionBusy(false);
    }
  }

  function handleEpisodeChange(episodeId: string) {
    if (episodeId === activeEpisodeId) return;

    const warning = metaDirty
      ? "当前分集设定有未保存修改，切换会丢弃这些修改。"
      : "当前剧本文字草稿会保留在本集，确定切换吗？";
    if ((dirty || metaDirty) && !window.confirm(`${warning}确定继续吗？`)) return;

    setActiveEpisode(episodeId);
    setRevisionDraft(null);
  }

  return (
    <div className="script-workspace">
      {activeEpisode ? (
        <div className="script-roster-layout">
          <aside className="script-roster" aria-label="分集目录">
            <div className="script-roster-heading">
              <b>分集目录</b>
              <span>{episodes.length} 集</span>
            </div>
            <ul className="script-roster-list">
              {episodes.map((episode) => {
                const hasScript = episode.script.trim().length > 0;
                const isActiveEpisode = episode.id === activeEpisode.id;
                return (
                  <li key={episode.id}>
                    <Button
                      unstyled
                      type="button"
                      className={isActiveEpisode ? "is-active" : ""}
                      aria-current={isActiveEpisode ? "true" : undefined}
                      onClick={() => handleEpisodeChange(episode.id)}
                    >
                      <span className="script-roster-index">
                        {String(episode.number).padStart(2, "0")}
                      </span>
                      <span className="script-roster-copy">
                        <b>{episode.title}</b>
                        <small>{hasScript ? "已有剧本" : "待编写"}</small>
                      </span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <div className="script-detail-stage">
            <header className="script-detail-head">
              <div>
                <span>第 {activeEpisode.number} 集</span>
                <h3>{episodeMetaDraft.title || activeEpisode.title}</h3>
                <small className={dirty || metaDirty ? "script-dirty" : "script-clean"}>
                  {dirty || metaDirty ? "有未保存修改" : "已保存"}
                  {" · "}
                  时间轴剧本
                </small>
              </div>
              <div className="script-toolbar-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() =>
                    onStartAIEdit({
                      kind: "episode",
                      assetId: activeEpisode.id,
                      title: `第 ${activeEpisode.number} 集 · ${activeEpisode.title}`,
                      currentValues: { ...episodeMetaDraft, script: draft },
                      onApply: async (field, value) => {
                        const metadata =
                          field === "script"
                            ? episodeMetaDraft
                            : { ...episodeMetaDraft, [field]: value };
                        setEpisodeMetaDraft(metadata);
                        const nextScript = field === "script" ? value : draft;
                        if (field === "script") onDraftChange(value);
                        return onSave(activeEpisode, nextScript, metadata);
                      },
                    })
                  }
                >
                  <WandSparkles size={13} />
                  AI 调整
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() => void setHistoryOpen((open) => !open)}
                >
                  <HistoryIcon size={13} /> 版本记录
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => onSave(activeEpisode, draft, episodeMetaDraft)}
                  disabled={(!dirty && !metaDirty) || busy === `save-${activeEpisode.id}`}
                >
                  <Save size={14} /> {busy === `save-${activeEpisode.id}` ? "保存中…" : "保存本集"}
                </Button>
              </div>
            </header>

            <div className="script-detail-body">
              {historyOpen ? (
                <AssetHistoryPanel
                  assetId={activeEpisode.id}
                  title="剧本版本"
                  onLoad={onLoadRevisions}
                  onRestore={onRestoreRevision}
                />
              ) : null}

              <Collapsible className="script-meta-details">
                <CollapsibleTrigger>
                  <span>分集设定</span>
                  <small>大纲、开场钩子、伏笔与集尾悬念</small>
                  <ChevronRight size={14} />
                </CollapsibleTrigger>
                <div className="episode-meta-editor">
                  <Label>
                    集标题
                    <Input
                      value={episodeMetaDraft.title}
                      onChange={(event) =>
                        setEpisodeMetaDraft({ ...episodeMetaDraft, title: event.target.value })
                      }
                    />
                  </Label>
                  <Label>
                    开场钩子
                    <Textarea
                      value={episodeMetaDraft.hook}
                      onChange={(event) =>
                        setEpisodeMetaDraft({ ...episodeMetaDraft, hook: event.target.value })
                      }
                    />
                  </Label>
                  <Label>
                    本集大纲
                    <Textarea
                      value={episodeMetaDraft.outline}
                      onChange={(event) =>
                        setEpisodeMetaDraft({ ...episodeMetaDraft, outline: event.target.value })
                      }
                    />
                  </Label>
                  <Label>
                    伏笔 / 回收计划
                    <Textarea
                      value={episodeMetaDraft.foreshadowing}
                      onChange={(event) =>
                        setEpisodeMetaDraft({
                          ...episodeMetaDraft,
                          foreshadowing: event.target.value,
                        })
                      }
                    />
                  </Label>
                  <Label>
                    集尾悬念
                    <Textarea
                      value={episodeMetaDraft.cliffhanger}
                      onChange={(event) =>
                        setEpisodeMetaDraft({
                          ...episodeMetaDraft,
                          cliffhanger: event.target.value,
                        })
                      }
                    />
                  </Label>
                </div>
              </Collapsible>

              <div className="script-editor-shell">
                <Textarea
                  className="script-textarea"
                  value={draft}
                  onChange={(event) => {
                    onDraftChange(event.target.value);
                    setRevisionDraft(null);
                  }}
                  placeholder="按时间轴编辑：用【0–4秒】标注范围，写清画面动作、台词和声音。"
                />
              </div>

              <div className="script-editor-foot">
                <span>
                  <Pencil size={13} />{" "}
                  {dirty || metaDirty ? "修改尚未写入项目" : "支持直接编辑 · 保存后写入本地数据库"}
                </span>
                <span>{draft.length} 字符</span>
              </div>

              <Collapsible className="script-ai-revision">
                <CollapsibleTrigger>
                  <span>
                    <WandSparkles size={14} /> AI 改写本集
                  </span>
                  <small>生成候选稿，不会直接覆盖正文</small>
                  <ChevronRight size={14} />
                </CollapsibleTrigger>
                <div className="revision-panel">
                  <div>
                    <b>
                      <WandSparkles size={14} /> 描述改写方向
                    </b>
                    <small>候选稿可检查、手动调整后再采用。</small>
                  </div>
                  <Textarea
                    value={instruction}
                    onChange={(event) => setInstruction(event.target.value)}
                    placeholder="例如：保留原有剧情事实，改成连续的秒级时间轴；每段写清具体动作、对白和声音，并保留当前结尾。"
                    maxLength={4000}
                  />
                  <div className="revision-actions">
                    <span>{instruction.length}/4000</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => void requestRevision()}
                      disabled={revisionBusy || instruction.trim().length < 4 || !draft.trim()}
                    >
                      <WandSparkles size={13} /> {revisionBusy ? "正在生成候选稿…" : "生成修改稿"}
                    </Button>
                  </div>
                  {revisionError ? <p className="revision-error">{revisionError}</p> : null}
                  {revisionDraft ? (
                    <div className="revision-result">
                      <Label>AI 修改稿 · {revisionDraft.notes}</Label>
                      <Textarea
                        value={revisionDraft.script}
                        onChange={(event) =>
                          setRevisionDraft({ ...revisionDraft, script: event.target.value })
                        }
                      />
                      <div className="revision-actions">
                        <span>检查候选稿后再采用</span>
                        <Button
                          variant="default"
                          size="sm"
                          type="button"
                          onClick={() => {
                            onDraftChange(revisionDraft.script);
                            setRevisionDraft(null);
                          }}
                        >
                          <Check size={13} /> 采用到编辑区
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </Collapsible>
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-panel">剧本生成中，完成后即可编辑。</div>
      )}
    </div>
  );
}
