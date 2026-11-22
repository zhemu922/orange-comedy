"use client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import Image from "next/image";
import { useState } from "react";
import {
  ArrowRight,
  Clapperboard,
  ImagePlus,
  Palette,
  Pencil,
  Save,
  WandSparkles,
  History as HistoryIcon,
} from "lucide-react";
import type { AssetRevisionRecord, CharacterRecord, ProjectBundle, ShotRecord } from "@/lib/types";
import { AssetHistoryPanel } from "@/components/text-workspaces";
import { mediaUrl } from "@/components/studio-utils";
import type { AIEditRequest } from "@/components/studio-types";

type EditableCharacter = Pick<
  CharacterRecord,
  | "name"
  | "role"
  | "age"
  | "description"
  | "personality"
  | "motivation"
  | "visualDescription"
  | "voice"
  | "palette"
  | "costume"
>;
const characterEditFields: Array<{
  key: keyof EditableCharacter;
  label: string;
  multiline?: boolean;
}> = [
  { key: "name", label: "人物名称" },
  { key: "role", label: "剧情身份" },
  { key: "age", label: "年龄" },
  { key: "description", label: "人物简介", multiline: true },
  { key: "personality", label: "性格关键词", multiline: true },
  { key: "motivation", label: "人物动机", multiline: true },
  { key: "visualDescription", label: "稳定外观合同", multiline: true },
  { key: "costume", label: "服装设定", multiline: true },
  { key: "palette", label: "主辅色" },
  { key: "voice", label: "声音设定" },
];
function characterDraft(character: CharacterRecord): EditableCharacter {
  return Object.fromEntries(
    characterEditFields.map(({ key }) => [key, character[key]]),
  ) as EditableCharacter;
}

export function CharactersWorkspace({
  bundle,
  onSave,
  onRevise,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  onSave: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>;
  onRevise: (
    id: string,
    instruction: string,
    currentCharacter: Partial<CharacterRecord>,
  ) => Promise<{ character: Partial<CharacterRecord>; notes: string }>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [selectedCharacterId, setSelectedCharacterId] = useState(bundle.characters[0]?.id ?? "");
  const activeCharacter =
    bundle.characters.find((character) => character.id === selectedCharacterId) ??
    bundle.characters[0];
  return (
    <div className="characters-workspace">
      <div className="section-heading">
        <div>
          <div className="eyebrow">CHARACTER BIBLE</div>
          <h2>人物档案</h2>
          <p>整理人物身份、性格、动机与外观设定；人物图片在图片生成模块管理。</p>
        </div>
        <span className="small-chip">
          <Palette size={13} /> {bundle.characters.length} 位角色
        </span>
      </div>
      {bundle.characters.length ? (
        <>
          <div className="character-roster-layout">
            <aside className="character-roster" aria-label="人物目录">
              <div className="character-roster-heading">
                <b>人物目录</b>
                <span>{bundle.characters.length} 位</span>
              </div>
              <ul className="character-roster-list">
                {bundle.characters.map((character, index) => (
                  <li key={character.id}>
                    <Button
                      unstyled
                      variant="default"
                      size="default"
                      type="button"
                      className={activeCharacter?.id === character.id ? "is-active" : ""}
                      aria-current={activeCharacter?.id === character.id ? "true" : undefined}
                      onClick={() => setSelectedCharacterId(character.id)}
                    >
                      <span className="character-roster-index">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="character-roster-copy">
                        <b>{character.name}</b>
                        <small>{character.role || "角色"}</small>
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </aside>
            {activeCharacter && (
              <div className="character-profile-stage">
                <div className="character-profile-stage-head">
                  <span>角色设定</span>
                  <small>
                    {String(bundle.characters.indexOf(activeCharacter) + 1).padStart(2, "0")} /{" "}
                    {String(bundle.characters.length).padStart(2, "0")}
                  </small>
                </div>
                <div className="character-grid">
                  <CharacterAssetCard
                    character={activeCharacter}
                    index={bundle.characters.indexOf(activeCharacter)}
                    onGenerate={() => undefined}
                    onSave={onSave}
                    onRevise={onRevise}
                    onLoadRevisions={onLoadRevisions}
                    onRestoreRevision={onRestoreRevision}
                    busy={busy}
                    taskActive={false}
                    imageConnected={false}
                    showImageAction={false}
                    onStartAIEdit={onStartAIEdit}
                  />
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="empty-panel">
          <Palette size={23} />
          故事架构师完成后，人物设定会展示在这里。
        </div>
      )}
    </div>
  );
}

function CharacterAssetCard({
  character,
  index,
  onGenerate,
  onSave,
  onRevise,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  taskActive,
  imageConnected,
  showImageAction = true,
  onStartAIEdit,
}: {
  character: CharacterRecord;
  index: number;
  onGenerate: (kind: "character" | "shot", id: string) => void;
  onSave: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>;
  onRevise: (
    id: string,
    instruction: string,
    currentCharacter: Partial<CharacterRecord>,
  ) => Promise<{ character: Partial<CharacterRecord>; notes: string }>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  taskActive: boolean;
  imageConnected: boolean;
  showImageAction?: boolean;
  onStartAIEdit?: (request: AIEditRequest) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EditableCharacter>(() => characterDraft(character));
  const [instruction, setInstruction] = useState("");
  const [revisionNotes, setRevisionNotes] = useState("");
  const [revisionError, setRevisionError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [revisionBusy, setRevisionBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  function beginEdit() {
    setDraft(characterDraft(character));
    setInstruction("");
    setRevisionNotes("");
    setRevisionError("");
    setSaveError("");
    setEditing(true);
  }
  async function persistDraft() {
    setSaveError("");
    if (await onSave(character.id, draft)) setEditing(false);
    else setSaveError("保存失败，请查看页面提示后重试。");
  }
  async function requestRevision() {
    if (instruction.trim().length < 4 || revisionBusy) return;
    setRevisionBusy(true);
    setRevisionError("");
    try {
      const result = await onRevise(character.id, instruction.trim(), draft);
      setDraft((current) => ({ ...current, ...result.character }));
      setRevisionNotes(result.notes);
    } catch (error) {
      setRevisionError(error instanceof Error ? error.message : "生成人物修改稿失败。");
    } finally {
      setRevisionBusy(false);
    }
  }
  return (
    <article className="character-card">
      <div className={`character-visual character-visual-${index % 4}`}>
        <div className="character-not-generated">
          <Palette size={24} />
          <b>{character.name}</b>
          <span>人物资料与外观文字设定</span>
          <small>三视图请在「图片生成」模块查看</small>
        </div>
      </div>
      <div className="character-card-body">
        {editing ? (
          <>
            <div className="asset-editor-head">
              <div>
                <span>人物设定编辑</span>
                <small>更改只影响此角色。保存后原有图片仍保留。</small>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                取消
              </Button>
            </div>
            <div className="asset-edit-grid">
              {characterEditFields.map(({ key, label, multiline }) => (
                <Label
                  key={key}
                  className={`asset-edit-field ${multiline ? "asset-edit-wide" : ""}`}
                >
                  <span>{label}</span>
                  {multiline ? (
                    <Textarea
                      value={draft[key]}
                      onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    />
                  ) : (
                    <Input
                      value={draft[key]}
                      onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    />
                  )}
                </Label>
              ))}
            </div>
            <div className="asset-revise-box">
              <Label>AI 局部修订</Label>
              <Textarea
                value={instruction}
                onChange={(event) => setInstruction(event.target.value)}
                placeholder="例如：让她更有防备心，但保留医女身份和现有外观。"
                maxLength={4000}
              />
              <div className="revision-actions">
                <span>
                  {revisionNotes || revisionError || "生成的建议只填入本表单，不会自动保存。"}
                </span>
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
                disabled={busy === `save-character-${character.id}`}
              >
                <Save size={13} />{" "}
                {busy === `save-character-${character.id}` ? "保存中…" : "保存人物设定"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="character-title-row">
              <div>
                <div className="character-type">{character.role}</div>
                <h3>{character.name}</h3>
              </div>
              <span className="character-age">{character.age || "—"}</span>
            </div>
            <p className="character-description">{character.description}</p>
            <div className="character-info">
              <div>
                <span>性格关键词</span>
                <p>{character.personality}</p>
              </div>
              <div>
                <span>人物动机</span>
                <p>{character.motivation}</p>
              </div>
              <div>
                <span>外观合同</span>
                <p>{character.visualDescription}</p>
              </div>
              <div>
                <span>服装 / 配色</span>
                <p>
                  {character.costume} · {character.palette}
                </p>
              </div>
              <div>
                <span>声音设定</span>
                <p>{character.voice}</p>
              </div>
            </div>
            <div className="character-card-foot">
              {onStartAIEdit && (
                <Button
                  variant="link"
                  className="text-action"
                  onClick={() =>
                    onStartAIEdit({
                      kind: "character",
                      assetId: character.id,
                      title: `人物 · ${character.name}`,
                      onApply: (field, value) =>
                        onSave(character.id, { [field]: value } as Partial<CharacterRecord>),
                    })
                  }
                >
                  <WandSparkles size={14} /> AI 调整字段
                </Button>
              )}
              <Button variant="link" className="text-action" onClick={beginEdit}>
                <Pencil size={14} /> 编辑 / AI 修订
              </Button>
              <Button
                variant="link"
                className="text-action"
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <HistoryIcon size={14} /> 版本记录
              </Button>
              {showImageAction && (
                <Button
                  variant="link"
                  className="text-action"
                  onClick={() => onGenerate("character", character.id)}
                  disabled={!imageConnected || taskActive || busy === `character-${character.id}`}
                >
                  <ImagePlus size={14} />{" "}
                  {busy === `character-${character.id}`
                    ? "生成中…"
                    : character.imagePath
                      ? "重做角色图"
                      : "生成三视图"}
                </Button>
              )}
            </div>
            {historyOpen && (
              <AssetHistoryPanel
                assetId={character.id}
                title="人物版本"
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

export function CharacterImageWorkspace({
  characters,
  onGenerate,
  onSave,
  onLoadRevisions,
  onRestoreRevision,
  busy,
  taskActive,
  imageConnected,
  onConfigure,
  onStartAIEdit,
}: {
  characters: CharacterRecord[];
  onGenerate: (kind: "character" | "shot", id: string) => void;
  onSave: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>;
  onLoadRevisions: (id: string) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (id: string) => Promise<void>;
  busy: string;
  taskActive: boolean;
  imageConnected: boolean;
  onConfigure: () => void;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [historyCharacterId, setHistoryCharacterId] = useState("");
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [negativePromptDrafts, setNegativePromptDrafts] = useState<Record<string, string>>({});
  async function savePrompt(character: CharacterRecord) {
    const prompt = promptDrafts[character.id] ?? character.turnaroundPrompt ?? "";
    const negativePrompt = negativePromptDrafts[character.id] ?? character.negativePrompt ?? "";
    if (await onSave(character.id, { turnaroundPrompt: prompt, negativePrompt })) {
      setPromptDrafts((current) => ({ ...current, [character.id]: prompt }));
      setNegativePromptDrafts((current) => ({ ...current, [character.id]: negativePrompt }));
    }
  }
  return (
    <div className="character-image-workspace">
      <div className="section-heading">
        <div>
          <div className="eyebrow">CHARACTER IMAGE ASSETS</div>
          <h2>人物三视图</h2>
          <p>使用已确认的人物外观设定生成角色参考图，用于后续画面保持造型一致。</p>
        </div>
        <span className="small-chip">
          <ImagePlus size={13} /> {characters.filter((character) => character.imagePath).length} /{" "}
          {characters.length} 已生成
        </span>
      </div>
      {!imageConnected && (
        <div className="inline-notice">
          <ImagePlus size={15} />
          <span>图片模型尚未连接。连接后可为每个角色单独生成或重做三视图。</span>
          <Button variant="default" size="default" onClick={onConfigure}>
            配置图像模型 <ArrowRight size={13} />
          </Button>
        </div>
      )}
      {characters.length ? (
        <div className="character-image-grid">
          {characters.map((character, index) => (
            <article className="character-image-card" key={character.id}>
              <div className={`character-image-preview character-visual-${index % 4}`}>
                {character.imagePath ? (
                  <Image
                    fill
                    sizes="(max-width: 700px) 100vw, 260px"
                    unoptimized
                    src={mediaUrl(character.imagePath)}
                    alt={`${character.name} 三视图`}
                  />
                ) : (
                  <div className="character-not-generated">
                    <Palette size={22} />
                    <b>尚未生成三视图</b>
                    <span>{character.visualDescription || "图片生成后将在此展示"}</span>
                  </div>
                )}
                <span className="shot-frame-tag">
                  {character.imagePath ? "CHARACTER SHEET" : "IMAGE PENDING"}
                </span>
              </div>
              <div className="character-image-card-body">
                <div>
                  <small>{character.role || "角色"}</small>
                  <h3>{character.name}</h3>
                </div>
                <Label className="character-image-prompt">
                  <span>三视图提示词</span>
                  <Textarea
                    value={
                      promptDrafts[character.id] ??
                      character.turnaroundPrompt ??
                      character.visualDescription ??
                      ""
                    }
                    onChange={(event) =>
                      setPromptDrafts((current) => ({
                        ...current,
                        [character.id]: event.target.value,
                      }))
                    }
                    placeholder="补充正面、侧面、背面造型与一致性要求"
                  />
                </Label>
                <Label className="character-image-prompt">
                  <span>排除项</span>
                  <Textarea
                    value={negativePromptDrafts[character.id] ?? character.negativePrompt ?? ""}
                    onChange={(event) =>
                      setNegativePromptDrafts((current) => ({
                        ...current,
                        [character.id]: event.target.value,
                      }))
                    }
                    placeholder="不希望出现的造型、色彩或构图"
                  />
                </Label>
                <div className="character-image-actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onStartAIEdit({
                        kind: "character",
                        assetId: character.id,
                        title: `人物三视图 · ${character.name}`,
                        field: "turnaroundPrompt",
                        currentValues: {
                          turnaroundPrompt:
                            promptDrafts[character.id] ??
                            character.turnaroundPrompt ??
                            character.visualDescription ??
                            "",
                        },
                        onApply: async (_field, value) => {
                          const saved = await onSave(character.id, { turnaroundPrompt: value });
                          if (saved)
                            setPromptDrafts((current) => ({ ...current, [character.id]: value }));
                          return saved;
                        },
                      })
                    }
                  >
                    <WandSparkles size={13} />
                    AI 调整三视图
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      onStartAIEdit({
                        kind: "character",
                        assetId: character.id,
                        title: `人物图片排除项 · ${character.name}`,
                        field: "negativePrompt",
                        currentValues: {
                          negativePrompt:
                            negativePromptDrafts[character.id] ?? character.negativePrompt ?? "",
                        },
                        onApply: async (_field, value) => {
                          const saved = await onSave(character.id, { negativePrompt: value });
                          if (saved)
                            setNegativePromptDrafts((current) => ({
                              ...current,
                              [character.id]: value,
                            }));
                          return saved;
                        },
                      })
                    }
                  >
                    <WandSparkles size={13} />
                    调整排除项
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setHistoryCharacterId((current) =>
                        current === character.id ? "" : character.id,
                      )
                    }
                  >
                    <HistoryIcon size={13} />
                    版本记录
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void savePrompt(character)}
                    disabled={
                      busy === `save-character-${character.id}` ||
                      ((promptDrafts[character.id] ??
                        character.turnaroundPrompt ??
                        character.visualDescription ??
                        "") === (character.turnaroundPrompt ?? character.visualDescription ?? "") &&
                        (negativePromptDrafts[character.id] ?? character.negativePrompt ?? "") ===
                          (character.negativePrompt ?? ""))
                    }
                  >
                    {busy === `save-character-${character.id}` ? "保存中…" : "保存提示词"}
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => onGenerate("character", character.id)}
                    disabled={!imageConnected || taskActive || busy === `character-${character.id}`}
                  >
                    <ImagePlus size={13} />
                    {busy === `character-${character.id}`
                      ? "生成中…"
                      : character.imagePath
                        ? "重新生成"
                        : "生成三视图"}
                  </Button>
                </div>
                {historyCharacterId === character.id && (
                  <AssetHistoryPanel
                    assetId={character.id}
                    title={`${character.name} 图片版本`}
                    onLoad={onLoadRevisions}
                    onRestore={onRestoreRevision}
                  />
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-panel">
          <Palette size={22} />
          先在文本创作模块生成并确认人物档案，再来生成三视图。
        </div>
      )}
    </div>
  );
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
