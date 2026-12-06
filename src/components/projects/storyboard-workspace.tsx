"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { AssetHistoryPanel } from "@/components/projects/asset-history-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { mediaUrl } from "@/lib/display-format";
import type { AssetRevisionRecord, ProjectBundle, ShotRecord } from "@/lib/types";
import {
  ArrowRight,
  Clapperboard,
  History as HistoryIcon,
  ImagePlus,
  Info,
  Pencil,
  RefreshCw,
  Save,
  WandSparkles,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

type EditableShot = Pick<
  ShotRecord,
  | "sceneTitle"
  | "description"
  | "action"
  | "composition"
  | "camera"
  | "dialogue"
  | "sound"
  | "imagePrompt"
  | "videoPrompt"
  | "duration"
>;

const shotEditFields: Array<{ key: Exclude<keyof EditableShot, "duration">; label: string }> = [
  { key: "sceneTitle", label: "场景标题" },
  { key: "description", label: "场景说明" },
  { key: "action", label: "画面动作" },
  { key: "composition", label: "构图" },
  { key: "camera", label: "机位 / 运镜" },
  { key: "dialogue", label: "对白" },
  { key: "sound", label: "声音设计" },
  { key: "imagePrompt", label: "图像提示词" },
  { key: "videoPrompt", label: "视频提示词" },
];

function shotDraft(shot: ShotRecord): EditableShot {
  return Object.fromEntries([
    ...shotEditFields.map(({ key }) => [key, shot[key]]),
    ["duration", shot.duration],
  ]) as EditableShot;
}

export function StoryboardWorkspace({
  bundle,
  focusEpisodeNumber,
  recoveryError,
  recoveryEpisodeNumber,
  recoveryRequestId,
  canContinue,
  onContinue,
  onGenerateImage,
  onSave,
  onRevise,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  taskActive,
  imageConnected,
  onConfigure,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  focusEpisodeNumber: number | null;
  recoveryError: string;
  recoveryEpisodeNumber: number;
  recoveryRequestId: number;
  canContinue: boolean;
  onContinue: () => void;
  onGenerateImage: (kind: "character" | "shot", id: string) => void;
  onSave: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>;
  onRevise: (
    id: string,
    instruction: string,
    currentShot: Partial<ShotRecord>,
  ) => Promise<{ shot: Partial<ShotRecord>; notes: string }>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  taskActive: boolean;
  imageConnected: boolean;
  onConfigure: () => void;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const episodes = useMemo(
    () => [...bundle.episodes].sort((a, b) => a.number - b.number),
    [bundle.episodes],
  );
  const grouped = useMemo(
    () =>
      episodes.map((episode) => ({
        episode,
        shots: bundle.shots
          .filter((shot) => shot.episodeId === episode.id)
          .sort((a, b) => a.number - b.number),
      })),
    [bundle.shots, episodes],
  );

  const initialEpisodeId =
    episodes.find((episode) => episode.number === (focusEpisodeNumber ?? recoveryEpisodeNumber))
      ?.id ??
    episodes[0]?.id ??
    "";
  const [activeEpisodeId, setActiveEpisodeId] = useState(initialEpisodeId);
  const [activeShotId, setActiveShotId] = useState("");

  const activeGroup =
    grouped.find((item) => item.episode.id === activeEpisodeId) ?? grouped[0] ?? null;
  const activeShot =
    activeGroup?.shots.find((shot) => shot.id === activeShotId) ?? activeGroup?.shots[0] ?? null;

  useEffect(() => {
    if (!focusEpisodeNumber) return;
    const nextId = episodes.find((episode) => episode.number === focusEpisodeNumber)?.id;
    if (nextId) setActiveEpisodeId(nextId);
  }, [focusEpisodeNumber, recoveryRequestId, episodes]);

  useEffect(() => {
    if (!activeGroup) {
      setActiveShotId("");
      return;
    }
    if (!activeGroup.shots.some((shot) => shot.id === activeShotId)) {
      setActiveShotId(activeGroup.shots[0]?.id ?? "");
    }
  }, [activeGroup, activeShotId]);

  if (!activeGroup) {
    return (
      <div className="storyboard-workspace">
        <div className="empty-panel">
          <Clapperboard size={22} />
          分镜导演完成后，镜头卡片会出现在这里。
        </div>
      </div>
    );
  }

  const { episode, shots } = activeGroup;
  const readyCount = shots.filter((shot) => shot.imagePath).length;
  const duration = shots.reduce((total, shot) => total + shot.duration, 0);
  const showRecovery =
    Boolean(recoveryError) && episode.number === recoveryEpisodeNumber && recoveryRequestId > 0;

  return (
    <div className="storyboard-workspace">
      <div className="image-roster-layout">
        <aside className="image-roster" aria-label="分集目录">
          <div className="image-roster-heading">
            <b>分集目录</b>
            <span>{episodes.length} 集</span>
          </div>
          <ul className="image-roster-list">
            {grouped.map(({ episode: item, shots: episodeShots }) => {
              const isActive = item.id === episode.id;
              const generated = episodeShots.filter((shot) => shot.imagePath).length;
              return (
                <li key={item.id}>
                  <Button
                    unstyled
                    type="button"
                    className={isActive ? "is-active" : ""}
                    aria-current={isActive ? "true" : undefined}
                    id={`storyboard-episode-${item.number}`}
                    onClick={() => setActiveEpisodeId(item.id)}
                  >
                    <span className="image-roster-index">
                      {String(item.number).padStart(2, "0")}
                    </span>
                    <span className="image-roster-copy">
                      <b>{item.title}</b>
                      <small>
                        {generated} / {episodeShots.length} 张 ·{" "}
                        {episodeShots.reduce((total, shot) => total + shot.duration, 0)} 秒
                      </small>
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="image-detail-stage">
          <header className="image-detail-head">
            <div className="image-detail-identity">
              <h3>{episode.title}</h3>
              <p className="image-detail-meta">
                <span className="image-detail-role">第 {episode.number} 集</span>
                <span className="image-detail-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span className="image-detail-status">
                  {readyCount} / {shots.length} 张已生成 · {duration} 秒
                </span>
              </p>
            </div>
          </header>

          <div className="image-detail-scroll">
            {!imageConnected ? (
              <div className="inline-notice">
                <ImagePlus size={15} />
                <span>
                  当前显示的是文本分镜设计，并非已生成画面。连接图片服务后可按镜头生成关键帧。
                </span>
                <Button variant="default" size="default" onClick={onConfigure}>
                  配置图像模型 <ArrowRight size={13} />
                </Button>
              </div>
            ) : null}

            {showRecovery ? (
              <StoryboardRecoveryBanner
                duration={duration}
                targetDuration={bundle.targetDuration}
                canContinue={canContinue}
                onContinue={onContinue}
              />
            ) : null}

            {shots.length ? (
              <>
                <div className="storyboard-shot-strip" aria-label="本集镜头">
                  {shots.map((shot) => {
                    const isActive = shot.id === activeShot?.id;
                    return (
                      <Button
                        unstyled
                        type="button"
                        key={shot.id}
                        className={`storyboard-shot-thumb${isActive ? " is-active" : ""}`}
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => setActiveShotId(shot.id)}
                      >
                        <span className="storyboard-shot-thumb-frame">
                          {shot.imagePath ? (
                            <Image
                              fill
                              sizes="96px"
                              unoptimized
                              src={mediaUrl(shot.imagePath)}
                              alt=""
                            />
                          ) : (
                            <span
                              className={`shot-placeholder shot-placeholder-${shot.number % 4}`}
                            >
                              <small>{shot.duration}s</small>
                            </span>
                          )}
                        </span>
                        <span className="storyboard-shot-thumb-copy">
                          <b>{String(shot.number).padStart(2, "0")}</b>
                          <small>{shot.imagePath ? "已生成" : "待生成"}</small>
                        </span>
                      </Button>
                    );
                  })}
                </div>

                {activeShot ? (
                  <ShotDetailStage
                    key={activeShot.id}
                    shot={activeShot}
                    onGenerateImage={onGenerateImage}
                    onSave={onSave}
                    onRevise={onRevise}
                    onLoadRevisions={onLoadRevisions}
                    onRestoreRevision={onRestoreRevision}
                    busy={busy}
                    taskActive={taskActive}
                    imageConnected={imageConnected}
                    onStartAIEdit={onStartAIEdit}
                  />
                ) : null}
              </>
            ) : (
              <div className="empty-inline">该集尚未拆解镜头。</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function StoryboardRecoveryBanner({
  duration,
  targetDuration,
  canContinue,
  onContinue,
}: {
  duration: number;
  targetDuration: number;
  canContinue: boolean;
  onContinue: () => void;
}) {
  const remaining = targetDuration - duration;
  const withinLimit = duration <= targetDuration;

  return (
    <div className="storyboard-recovery-guide" role="status">
      <Info size={16} aria-hidden="true" />
      <div>
        <b>
          {withinLimit
            ? `当前 ${duration}/${targetDuration} 秒，没有超过单集上限`
            : `当前 ${duration} 秒，超过上限 ${Math.abs(remaining)} 秒`}
        </b>
        <p>
          {withinLimit
            ? remaining > 0
              ? `已保存分镜不需要缩短。点击“继续生成”，系统会从中断处处理剩余 ${remaining} 秒；若本集片段已全部生成，会保留现有内容并继续后续审稿。`
              : "已保存分镜正好达到单集上限，可以直接继续生成后续内容。"
            : `需要在本集镜头中至少减少 ${Math.abs(remaining)} 秒，再保存后继续。编辑镜头时长范围为 2–15 秒。`}
        </p>
      </div>
      {canContinue && withinLimit ? (
        <Button size="sm" onClick={onContinue}>
          <RefreshCw size={13} /> 继续生成
        </Button>
      ) : null}
    </div>
  );
}

function ShotDetailStage({
  shot,
  onGenerateImage,
  onSave,
  onRevise,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  taskActive,
  imageConnected,
  onStartAIEdit,
}: {
  shot: ShotRecord;
  onGenerateImage: (kind: "character" | "shot", id: string) => void;
  onSave: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>;
  onRevise: (
    id: string,
    instruction: string,
    currentShot: Partial<ShotRecord>,
  ) => Promise<{ shot: Partial<ShotRecord>; notes: string }>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  taskActive: boolean;
  imageConnected: boolean;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditableShot>(() => shotDraft(shot));
  const [instruction, setInstruction] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [revisionError, setRevisionError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    setDraft(shotDraft(shot));
    setEditing(false);
    setInstruction("");
    setRevisionNotes("");
    setRevisionError("");
    setSaveError("");
    setHistoryOpen(false);
  }, [shot.id]);

  function beginEdit() {
    setDraft(shotDraft(shot));
    setInstruction("");
    setRevisionNotes("");
    setRevisionError("");
    setSaveError("");
    setEditing(true);
  }

  async function persistDraft() {
    setSaveError("");
    if (await onSave(shot.id, { ...draft, videoPrompt: shot.videoPrompt })) setEditing(false);
    else setSaveError("保存失败，请查看页面提示后重试。");
  }

  async function requestRevision() {
    if (instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true);
    setRevisionError("");
    try {
      const imageDraft = Object.fromEntries(
        Object.entries(draft).filter(([key]) => key !== "videoPrompt"),
      ) as Partial<EditableShot>;
      const result = await onRevise(shot.id, instruction.trim(), imageDraft);
      const imageRevision = Object.fromEntries(
        Object.entries(result.shot).filter(([key]) => key !== "videoPrompt"),
      ) as Partial<EditableShot>;
      setDraft((current) => ({ ...current, ...imageRevision, videoPrompt: shot.videoPrompt }));
      setRevisionNotes(result.notes);
    } catch (error) {
      setRevisionError(error instanceof Error ? error.message : "生成分镜修改稿失败。");
    } finally {
      setRevisionBusy(false);
    }
  }

  return (
    <article className="shot-detail-card">
      <header className="shot-detail-toolbar">
        <div className="image-detail-identity">
          <h4>{shot.sceneTitle}</h4>
          <p className="image-detail-meta">
            <span className="image-detail-role">镜头 {String(shot.number).padStart(2, "0")}</span>
            <span className="image-detail-meta-sep" aria-hidden="true">
              ·
            </span>
            <span className="image-detail-status">{shot.duration} 秒</span>
          </p>
        </div>
        <div className="image-detail-actions">
          <Button
            variant="ghost"
            size="sm"
            type="button"
            onClick={() => setHistoryOpen((open) => !open)}
          >
            <HistoryIcon size={13} /> 版本
          </Button>
          <Button variant="ghost" size="sm" type="button" onClick={beginEdit}>
            <Pencil size={13} /> 编辑
          </Button>
          <Button
            variant="default"
            size="sm"
            type="button"
            onClick={() => onGenerateImage("shot", shot.id)}
            disabled={!imageConnected || taskActive || busy === `shot-${shot.id}`}
          >
            <ImagePlus size={13} />
            {busy === `shot-${shot.id}` ? "生成中…" : shot.imagePath ? "重做关键帧" : "生成关键帧"}
          </Button>
        </div>
      </header>

      {historyOpen ? (
        <AssetHistoryPanel
          assetId={shot.id}
          title="镜头版本"
          onLoad={onLoadRevisions}
          onRestore={onRestoreRevision}
        />
      ) : null}

      <div className="shot-detail-main">
        <div className="shot-detail-frame-slot">
          <div className="shot-frame shot-detail-frame">
            {shot.imagePath ? (
              <Image
                fill
                sizes="(max-width: 900px) 42vw, 180px"
                unoptimized
                src={mediaUrl(shot.imagePath)}
                alt={shot.sceneTitle}
              />
            ) : (
              <div className={`shot-placeholder shot-placeholder-${shot.number % 4}`}>
                <div className="shot-crosshair" />
                <span>SHOT {String(shot.number).padStart(2, "0")}</span>
                <b>{shot.sceneTitle}</b>
                <small>{shot.duration}s</small>
              </div>
            )}
            <div className="shot-frame-tag">{shot.imagePath ? "KEYFRAME" : "TEXT PLAN"}</div>
          </div>
        </div>

        <div className="shot-detail-body">
          {editing ? (
            <div className="shot-detail-editor">
              <div className="asset-editor-head">
                <div>
                  <span>镜头 {String(shot.number).padStart(2, "0")} · 图片分镜</span>
                  <small>此处调整画面描述与图像提示词；视频提示词在视频成片模块编辑。</small>
                </div>
                <Button variant="ghost" size="sm" type="button" onClick={() => setEditing(false)}>
                  取消
                </Button>
              </div>
              <Label className="asset-edit-field">
                镜头时长（2–15 秒）
                <Input
                  type="number"
                  min={2}
                  max={15}
                  value={draft.duration}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      duration: Math.max(2, Math.min(15, Number(event.target.value) || 2)),
                    })
                  }
                />
              </Label>
              <div className="asset-edit-grid">
                {shotEditFields
                  .filter(({ key }) => key !== "videoPrompt")
                  .map(({ key, label }) => (
                    <Label key={key} className="asset-edit-field asset-edit-wide">
                      <span>{label}</span>
                      <Textarea
                        value={draft[key]}
                        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                      />
                    </Label>
                  ))}
              </div>
              <div className="asset-revise-box">
                <Label>AI 局部修订</Label>
                <Textarea
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="例如：镜头更紧张，保持同一场景和人物造型，改成一个可连续生成的推镜动作。"
                  maxLength={4000}
                />
                <div className="revision-actions">
                  <span>{revisionNotes || revisionError || "候选建议不会自动覆盖或保存。"}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    onClick={() => void requestRevision()}
                    disabled={revisionBusy || instruction.trim().length < 4}
                  >
                    <WandSparkles size={13} /> {revisionBusy ? "修订中…" : "生成建议"}
                  </Button>
                </div>
              </div>
              {saveError ? <p className="revision-error">{saveError}</p> : null}
              <div className="asset-edit-actions">
                <Button
                  variant="default"
                  size="sm"
                  type="button"
                  onClick={() => void persistDraft()}
                  disabled={busy === `save-shot-${shot.id}`}
                >
                  <Save size={13} /> {busy === `save-shot-${shot.id}` ? "保存中…" : "保存此镜头"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="shot-detail-summary">
              <div className="shot-detail-summary-lead">
                <p className="shot-detail-action">{shot.action}</p>
                <div className="shot-detail-camera">
                  <span>机位</span>
                  <b>{shot.camera}</b>
                </div>
              </div>
              <div className="shot-prompt">
                <span>图像提示词</span>
                <p>{shot.imagePrompt}</p>
              </div>
              <div className="shot-actions">
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={() =>
                    onStartAIEdit({
                      kind: "shot",
                      assetId: shot.id,
                      title: `镜头 ${String(shot.number).padStart(2, "0")} · ${shot.sceneTitle}`,
                      currentValues: draft,
                      onApply: (field, value) =>
                        onSave(shot.id, {
                          [field]: field === "duration" ? Number(value) : value,
                        } as Partial<ShotRecord>),
                    })
                  }
                >
                  <WandSparkles size={13} />
                  AI 调整字段
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
