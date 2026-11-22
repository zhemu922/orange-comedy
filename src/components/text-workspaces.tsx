"use client";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { useEffect, useState } from "react";
import {
  ArchiveRestore,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  History as HistoryIcon,
  Pencil,
  Save,
  ScanEye,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { AssetRevisionRecord, EpisodeRecord, ProjectBundle, StoryBible } from "@/lib/types";
import type { AIEditRequest } from "@/components/studio-types";
import { formatDate } from "@/components/studio-utils";

export function AssetHistoryPanel({
  assetId,
  title,
  onLoad,
  onRestore,
}: {
  assetId: string;
  title: string;
  onLoad: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestore: (id: string) => Promise<void>;
}) {
  const [revisions, setRevisions] = useState<AssetRevisionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState("");
  useEffect(() => {
    let cancelled = false;
    onLoad(assetId)
      .then((items) => {
        if (!cancelled) setRevisions(items);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "读取版本失败。");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [assetId, onLoad]);
  async function restore(id: string) {
    if (!window.confirm("恢复到此版本？当前内容会先自动保存为一个新版本，可再次恢复。")) return;
    setRestoring(id);
    setError("");
    try {
      await onRestore(id);
      setRevisions(await onLoad(assetId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "恢复失败。");
    } finally {
      setRestoring("");
    }
  }
  return (
    <div className="asset-history-panel">
      <div className="asset-history-heading">
        <b>
          <HistoryIcon size={13} /> {title}
        </b>
        <span>最多保留最近 50 个已保存版本</span>
      </div>
      {loading ? (
        <small className="asset-history-empty">正在读取版本…</small>
      ) : error ? (
        <small className="revision-error">{error}</small>
      ) : revisions.length ? (
        <div className="asset-history-list">
          {revisions.map((revision) => (
            <article key={revision.id}>
              <div>
                <b>{revision.summary}</b>
                <time>{formatDate(revision.createdAt)}</time>
                <small>
                  {revision.assetType === "episode"
                    ? String(revision.payload.script ?? "").length + " 字符"
                    : "已保存内容快照"}
                </small>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void restore(revision.id)}
                disabled={Boolean(restoring)}
              >
                <ArchiveRestore size={12} /> {restoring === revision.id ? "恢复中…" : "恢复"}
              </Button>
            </article>
          ))}
        </div>
      ) : (
        <small className="asset-history-empty">
          暂无历史版本。首次保存修改后，会自动保存修改前的内容。
        </small>
      )}
    </div>
  );
}

export function TextOverview({
  bundle,
  onSelectEpisode,
  onSaveStoryBible,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  onSelectEpisode: (id: string) => void;
  onSaveStoryBible: (storyBible: StoryBible) => Promise<boolean>;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [editingBible, setEditingBible] = useState(false);
  const [bibleDraft, setBibleDraft] = useState<StoryBible>(
    () =>
      bundle.storyBible ?? {
        logline: "",
        world: "",
        seasonArc: "",
        visualContract: "",
        audience: "",
      },
  );
  const [bibleSaving, setBibleSaving] = useState(false);
  const [activeOutlineId, setActiveOutlineId] = useState(bundle.episodes[0]?.id ?? "");
  const activeOutlineEpisode =
    bundle.episodes.find((episode) => episode.id === activeOutlineId) ?? bundle.episodes[0];
  async function saveBible() {
    setBibleSaving(true);
    if (await onSaveStoryBible(bibleDraft)) setEditingBible(false);
    setBibleSaving(false);
  }
  function startStoryBibleAI(field: string, title: string) {
    const source = editingBible
      ? bibleDraft
      : (bundle.storyBible ?? {
          logline: bundle.direction,
          world: "",
          seasonArc: "",
          visualContract: bundle.visualStyle,
          audience: "",
        });
    onStartAIEdit({
      kind: "storyBible",
      assetId: bundle.id,
      title,
      field,
      currentValues: { ...source },
      onApply: async (key, value) => {
        const next = { ...source, [key]: value };
        setBibleDraft(next);
        return onSaveStoryBible(next);
      },
    });
  }
  return (
    <div className="overview-content">
      <section className="story-plan-card">
        <div className="story-plan-heading">
          <span>整季设定</span>
          <div className="story-plan-actions">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => {
                if (!editingBible)
                  setBibleDraft(
                    bundle.storyBible ?? {
                      logline: "",
                      world: "",
                      seasonArc: "",
                      visualContract: "",
                      audience: "",
                    },
                  );
                setEditingBible((open) => !open);
              }}
            >
              <Pencil size={13} />
              {editingBible ? "取消编辑" : "编辑全部"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              type="button"
              onClick={() =>
                onStartAIEdit({ kind: "storyBible", assetId: bundle.id, title: "整季设定" })
              }
            >
              <WandSparkles size={13} />
              AI 调整
            </Button>
          </div>
        </div>
        {editingBible ? (
          <div className="bible-editor">
            <Label>
              一句话梗概
              <Textarea
                value={bibleDraft.logline}
                onChange={(event) => setBibleDraft({ ...bibleDraft, logline: event.target.value })}
              />
            </Label>
            <Label>
              世界规则
              <Textarea
                value={bibleDraft.world}
                onChange={(event) => setBibleDraft({ ...bibleDraft, world: event.target.value })}
              />
            </Label>
            <Label>
              整季主线与起伏
              <Textarea
                value={bibleDraft.seasonArc}
                onChange={(event) =>
                  setBibleDraft({ ...bibleDraft, seasonArc: event.target.value })
                }
              />
            </Label>
            <Label>
              视觉风格与制作约束
              <Textarea
                value={bibleDraft.visualContract}
                onChange={(event) =>
                  setBibleDraft({ ...bibleDraft, visualContract: event.target.value })
                }
              />
            </Label>
            <Label>
              目标受众
              <Input
                value={bibleDraft.audience}
                onChange={(event) => setBibleDraft({ ...bibleDraft, audience: event.target.value })}
              />
            </Label>
            <div className="bible-editor-actions">
              <span>保存后会用于后续剧本修订与画面生成。</span>
              <Button
                variant="default"
                size="sm"
                onClick={() => void saveBible()}
                disabled={bibleSaving}
              >
                <Save size={13} />
                {bibleSaving ? "保存中…" : "保存故事方案"}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="story-premise-grid">
              <div className="story-outline-summary">
                <div className="ai-field-entry">
                  <span>故事梗概</span>
                  <Button
                    variant="default"
                    size="default"
                    type="button"
                    onClick={() => startStoryBibleAI("logline", "故事梗概")}
                  >
                    <WandSparkles size={12} />
                    AI 调整
                  </Button>
                </div>
                <p>
                  {bundle.storyBible?.logline ||
                    bundle.direction ||
                    "和 AI 聊聊你的故事方向，确认后会在这里整理方案。"}
                </p>
              </div>
              <section className="season-arc-section">
                <div className="story-section-label">
                  <span>整季故事线</span>
                  <small>主角变化 · 核心冲突 · 结局走向</small>
                  <Button
                    variant="default"
                    size="default"
                    type="button"
                    onClick={() => startStoryBibleAI("seasonArc", "整季故事线")}
                  >
                    <WandSparkles size={12} />
                    AI 调整
                  </Button>
                </div>
                <p>{bundle.storyBible?.seasonArc || "故事主线生成后显示在这里。"}</p>
              </section>
            </div>
            <Collapsible className="story-world-details">
              <CollapsibleTrigger>
                <span>世界设定与视觉规则</span>
                <small>展开查看制作连续性设定</small>
                <ChevronRight size={14} />
              </CollapsibleTrigger>
              <div>
                <p>{bundle.storyBible?.world || "等待补充故事世界规则。"}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  className="ai-world-adjust"
                  onClick={() => startStoryBibleAI("world", "世界设定")}
                >
                  <WandSparkles size={12} />
                  AI 调整世界设定
                </Button>
                <p>
                  {bundle.storyBible?.visualContract || bundle.visualStyle || "等待补充视觉方向。"}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  className="ai-world-adjust"
                  onClick={() => startStoryBibleAI("visualContract", "视觉规则")}
                >
                  <WandSparkles size={12} />
                  AI 调整视觉规则
                </Button>
                {bundle.storyBible?.audience && (
                  <p>
                    <b>目标受众</b>
                    {bundle.storyBible.audience}
                  </p>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  className="ai-world-adjust"
                  onClick={() => startStoryBibleAI("audience", "目标受众")}
                >
                  <WandSparkles size={12} />
                  AI 调整目标受众
                </Button>
              </div>
            </Collapsible>
          </>
        )}
      </section>
      <section className="episode-outline-section">
        <div className="episode-outline-heading">
          <div>
            <h3>分集大纲</h3>
            <p>选择一集查看故事推进，进入剧本可继续细改。</p>
          </div>
        </div>
        {bundle.episodes.length ? (
          <>
            <nav className="episode-outline-strip" aria-label="选择分集大纲">
              {bundle.episodes.map((episode) => (
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  type="button"
                  key={episode.id}
                  className={activeOutlineEpisode?.id === episode.id ? "is-active" : ""}
                  aria-pressed={activeOutlineEpisode?.id === episode.id}
                  onClick={() => setActiveOutlineId(episode.id)}
                >
                  <span>{String(episode.number).padStart(2, "0")}</span>
                  <b>{episode.title}</b>
                  <small>{episode.script.trim() ? "有剧本" : "待写"}</small>
                </Button>
              ))}
            </nav>
            {activeOutlineEpisode && (
              <article className="episode-outline-detail">
                <div className="episode-outline-detail-head">
                  <div>
                    <span>第 {String(activeOutlineEpisode.number).padStart(2, "0")} 集</span>
                    <h4>{activeOutlineEpisode.title}</h4>
                  </div>
                  <div className="episode-outline-actions">
                    <Button
                      variant="link"
                      className="text-action"
                      onClick={() =>
                        onStartAIEdit({
                          kind: "episode",
                          assetId: activeOutlineEpisode.id,
                          title: `第 ${activeOutlineEpisode.number} 集 · ${activeOutlineEpisode.title}`,
                        })
                      }
                    >
                      <WandSparkles size={13} />
                      AI 调整
                    </Button>
                    <Button
                      variant="link"
                      className="text-action"
                      onClick={() => onSelectEpisode(activeOutlineEpisode.id)}
                    >
                      打开剧本 <ArrowRight size={14} />
                    </Button>
                  </div>
                </div>
                <p className="episode-outline-detail-copy">
                  {activeOutlineEpisode.outline || "本集大纲尚未生成。"}
                </p>
                <div className="episode-outline-beats">
                  <div>
                    <span>开场钩子</span>
                    <p>{activeOutlineEpisode.hook || "尚未补充"}</p>
                  </div>
                  <div>
                    <span>伏笔与回收</span>
                    <p>{activeOutlineEpisode.foreshadowing || "尚未补充"}</p>
                  </div>
                  <div>
                    <span>集尾推进</span>
                    <p>{activeOutlineEpisode.cliffhanger || "尚未补充"}</p>
                  </div>
                </div>
              </article>
            )}
          </>
        ) : (
          <div className="empty-panel">
            <BookOpen size={20} />
            完成与 AI 的故事讨论后，整季大纲和分集内容会显示在这里。
          </div>
        )}
      </section>
      {bundle.review?.issues?.length ? (
        <Collapsible className="story-review-disclosure">
          <CollapsibleTrigger>
            <span>
              <ScanEye size={14} />
              连贯性审阅
            </span>
            <b>{bundle.review.issues.length} 项待检查</b>
            <ChevronRight size={14} />
          </CollapsibleTrigger>
          <div className="issue-list">
            {bundle.review.issues.map((issue, index) => (
              <div className="issue-row" key={index}>
                <span className={`severity severity-${issue.severity}`} />{" "}
                <div>
                  <b>{issue.issue}</b>
                  <p>
                    {issue.evidence} · 建议：{issue.suggestion}
                  </p>
                </div>
                <small>{issue.category}</small>
              </div>
            ))}
          </div>
        </Collapsible>
      ) : null}
    </div>
  );
}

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
  return (
    <div className="script-workspace">
      <div className="script-layout">
        <aside className="episode-rail">
          <div className="rail-label">分集目录</div>
          {bundle.episodes.map((episode) => (
            <Button
              unstyled
              variant="default"
              size="default"
              key={episode.id}
              className={
                activeEpisodeId === episode.id
                  ? "episode-rail-item episode-selected"
                  : "episode-rail-item"
              }
              onClick={() => {
                const warning = metaDirty
                  ? "当前分集设定有未保存修改，切换会丢弃这些修改。"
                  : "当前剧本文字草稿会保留在本集，确定切换吗？";
                if (
                  activeEpisodeId !== episode.id &&
                  (dirty || metaDirty) &&
                  !window.confirm(`${warning}确定继续吗？`)
                )
                  return;
                setActiveEpisode(episode.id);
                setRevisionDraft(null);
              }}
            >
              <span>EP {String(episode.number).padStart(2, "0")}</span>
              <b>{episode.title}</b>
              <small>{episode.script ? `${episode.script.length} 字` : "剧本生成中"}</small>
            </Button>
          ))}
        </aside>
        {activeEpisode ? (
          <div className="script-editor-card">
            <div className="script-editor-head">
              <div>
                <span className="episode-num">
                  EP {String(activeEpisode.number).padStart(2, "0")}
                </span>
                <h3>{episodeMetaDraft.title || activeEpisode.title}</h3>
                <small className="script-format-note">时间轴剧本 · 动作 / 台词 / 声音</small>
                <small className={dirty || metaDirty ? "script-dirty" : "script-clean"}>
                  {dirty || metaDirty ? "有未保存修改" : "已保存"}
                </small>
              </div>
              <div className="script-toolbar-actions">
                <Button
                  variant="ghost"
                  size="sm"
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
                  onClick={() => void setHistoryOpen((open) => !open)}
                >
                  <HistoryIcon size={13} /> 版本记录
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onSave(activeEpisode, draft, episodeMetaDraft)}
                  disabled={(!dirty && !metaDirty) || busy === `save-${activeEpisode.id}`}
                >
                  <Save size={14} /> {busy === `save-${activeEpisode.id}` ? "保存中…" : "保存本集"}
                </Button>
              </div>
            </div>
            {historyOpen && (
              <AssetHistoryPanel
                assetId={activeEpisode.id}
                title="剧本版本"
                onLoad={onLoadRevisions}
                onRestore={onRestoreRevision}
              />
            )}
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
                      setEpisodeMetaDraft({ ...episodeMetaDraft, cliffhanger: event.target.value })
                    }
                  />
                </Label>
              </div>
            </Collapsible>
            <Textarea
              className="script-textarea"
              value={draft}
              onChange={(e) => {
                onDraftChange(e.target.value);
                setRevisionDraft(null);
              }}
              placeholder="按时间轴编辑：用【0–4秒】标注范围，写清画面动作、台词和声音。"
            />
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
                    onClick={() => void requestRevision()}
                    disabled={revisionBusy || instruction.trim().length < 4 || !draft.trim()}
                  >
                    <WandSparkles size={13} /> {revisionBusy ? "正在生成候选稿…" : "生成修改稿"}
                  </Button>
                </div>
                {revisionError && <p className="revision-error">{revisionError}</p>}
                {revisionDraft && (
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
                        onClick={() => {
                          onDraftChange(revisionDraft.script);
                          setRevisionDraft(null);
                        }}
                      >
                        <Check size={13} /> 采用到编辑区
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </Collapsible>
          </div>
        ) : (
          <div className="empty-panel">剧本生成中，完成后即可编辑。</div>
        )}
      </div>
    </div>
  );
}
