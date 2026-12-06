"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { AssetHistoryPanel } from "@/components/projects/asset-history-panel";
import type { AssetRevisionRecord, CharacterRecord, ProjectBundle } from "@/lib/types";
import {
  History as HistoryIcon,
  ImagePlus,
  Palette,
  Pencil,
  Save,
  WandSparkles,
} from "lucide-react";
import { useState } from "react";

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
            <div className="character-card-scroll">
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
            </div>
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
            <div className="character-card-scroll">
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
              {historyOpen && (
                <AssetHistoryPanel
                  assetId={character.id}
                  title="人物版本"
                  onLoad={onLoadRevisions}
                  onRestore={onRestoreRevision}
                />
              )}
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
          </>
        )}
      </div>
    </article>
  );
}
