"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { AssetHistoryPanel } from "@/components/projects/components/asset-history-panel";
import { mediaUrl } from "@/lib/display-format";
import type { AssetRevisionRecord, ProjectBundle, ShotRecord } from "@/lib/types";
import {
  ArrowRight,
  Clapperboard,
  History as HistoryIcon,
  ImagePlus,
  Pencil,
  Save,
  WandSparkles,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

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
  const episodes = bundle.episodes;
  const grouped = episodes.map((episode) => ({
    episode,
    shots: bundle.shots.filter((shot) => shot.episodeId === episode.id),
  }));
  return (
    <div className="storyboard-workspace">
      <div className="section-heading">
        <div>
          <div className="eyebrow">IMAGE ASSETS</div>
          <h2>图片分镜与关键帧</h2>
          <p>逐镜头编辑画面描述、生成关键帧并管理版本；视频生成在「视频成片」中单独配置。</p>
        </div>
        <span className="small-chip">
          <Clapperboard size={13} /> {bundle.shots.length} 个镜头
        </span>
      </div>
      {!imageConnected && (
        <div className="inline-notice">
          <ImagePlus size={15} />
          <span>当前显示的是文本分镜设计，并非已生成画面。连接图片服务后可按镜头生成关键帧。</span>
          <Button variant="default" size="default" onClick={onConfigure}>
            配置图像模型 <ArrowRight size={13} />
          </Button>
        </div>
      )}
      {grouped.map(({ episode, shots }) => (
        <section className="shot-episode" key={episode.id}>
          <div className="shot-episode-head">
            <span className="episode-num">EP {String(episode.number).padStart(2, "0")}</span>
            <h3>{episode.title}</h3>
            <span>
              {shots.length} 个镜头 · {shots.reduce((total, shot) => total + shot.duration, 0)} 秒
            </span>
            <div className="shot-episode-line" />
          </div>
          {shots.length ? (
            <div className="shot-grid">
              {shots.map((shot) => (
                <ShotAssetCard
                  key={shot.id}
                  shot={shot}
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
              ))}
            </div>
          ) : (
            <div className="empty-inline">该集尚未拆解镜头。</div>
          )}
        </section>
      ))}
      {!bundle.shots.length && (
        <div className="empty-panel">
          <Clapperboard size={22} />
          分镜导演完成后，镜头卡片会出现在这里。
        </div>
      )}
    </div>
  );
}

function ShotAssetCard({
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
    <article className="shot-card">
      <div className="shot-frame">
        {shot.imagePath ? (
          <Image
            fill
            sizes="(max-width: 480px) 100vw, (max-width: 780px) 48vw, 29vw"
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
      <div className="shot-card-content">
        {editing ? (
          <>
            <div className="asset-editor-head">
              <div>
                <span>镜头 {String(shot.number).padStart(2, "0")} · 图片分镜</span>
                <small>此处调整画面描述与图像提示词；视频提示词在视频成片模块编辑。</small>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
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
                  onClick={() => void requestRevision()}
                  disabled={revisionBusy || instruction.trim().length < 4}
                >
                  <WandSparkles size={13} /> {revisionBusy ? "修订中…" : "生成建议"}
                </Button>
              </div>
            </div>
            {saveError && <p className="revision-error">{saveError}</p>}
            <div className="asset-edit-actions">
              <Button
                variant="default"
                size="sm"
                onClick={() => void persistDraft()}
                disabled={busy === `save-shot-${shot.id}`}
              >
                <Save size={13} /> {busy === `save-shot-${shot.id}` ? "保存中…" : "保存此镜头"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="shot-card-top">
              <span>镜头 {String(shot.number).padStart(2, "0")}</span>
              <span>{shot.duration} 秒</span>
            </div>
            <h4>{shot.sceneTitle}</h4>
            <p>{shot.action}</p>
            <div className="shot-detail">
              <span>机位</span>
              {shot.camera}
            </div>
            <div className="shot-prompt">
              <span>图像提示词</span>
              <p>{shot.imagePrompt}</p>
            </div>
            <div className="shot-actions">
              <Button
                variant="link"
                className="text-action"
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
              <Button variant="link" className="text-action" onClick={beginEdit}>
                <Pencil size={13} /> 编辑 / AI 修订
              </Button>
              <Button
                variant="link"
                className="text-action"
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <HistoryIcon size={13} /> 版本记录
              </Button>
              <Button
                variant="link"
                className="text-action"
                onClick={() => onGenerateImage("shot", shot.id)}
                disabled={!imageConnected || taskActive || busy === `shot-${shot.id}`}
              >
                <ImagePlus size={13} />{" "}
                {busy === `shot-${shot.id}`
                  ? "生成中…"
                  : shot.imagePath
                    ? "重做关键帧"
                    : "生成关键帧"}
              </Button>
            </div>
            {historyOpen && (
              <AssetHistoryPanel
                assetId={shot.id}
                title="镜头版本"
                onLoad={onLoadRevisions}
                onRestore={onRestoreRevision}
              />
            )}
          </>
        )}
      </div>
    </article>
  );
}
