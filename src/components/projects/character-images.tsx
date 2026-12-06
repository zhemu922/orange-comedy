"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { AssetHistoryPanel } from "@/components/projects/asset-history-panel";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { mediaUrl } from "@/lib/display-format";
import type { AssetRevisionRecord, CharacterRecord } from "@/lib/types";
import {
  ArrowRight,
  Check,
  ChevronRight,
  History as HistoryIcon,
  ImagePlus,
  Palette,
  WandSparkles,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";

function shortCharacterRole(role: string) {
  const trimmed = role.trim();
  if (!trimmed) return "角色";
  const compact = trimmed.split(/[；;，,。.：:/／|]/)[0]?.trim() ?? trimmed;
  if (compact.length <= 10) return compact;
  return "角色";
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
  const [activeCharacterId, setActiveCharacterId] = useState(characters[0]?.id ?? "");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [promptDrafts, setPromptDrafts] = useState<Record<string, string>>({});
  const [negativePromptDrafts, setNegativePromptDrafts] = useState<Record<string, string>>({});

  const character =
    characters.find((item) => item.id === activeCharacterId) ?? characters[0] ?? null;
  const readyCount = characters.filter((item) => item.imagePath).length;

  useEffect(() => {
    if (!characters.length) {
      setActiveCharacterId("");
      return;
    }
    if (!characters.some((item) => item.id === activeCharacterId)) {
      setActiveCharacterId(characters[0].id);
    }
  }, [characters, activeCharacterId]);

  useEffect(() => {
    setHistoryOpen(false);
  }, [character?.id]);

  async function savePrompt(target: CharacterRecord) {
    const prompt = promptDrafts[target.id] ?? target.turnaroundPrompt ?? "";
    const negativePrompt = negativePromptDrafts[target.id] ?? target.negativePrompt ?? "";

    if (await onSave(target.id, { turnaroundPrompt: prompt, negativePrompt })) {
      setPromptDrafts((current) => ({ ...current, [target.id]: prompt }));
      setNegativePromptDrafts((current) => ({ ...current, [target.id]: negativePrompt }));
    }
  }

  function startPromptEdit(target: CharacterRecord) {
    onStartAIEdit({
      kind: "character",
      assetId: target.id,
      title: `人物三视图 · ${target.name}`,
      field: "turnaroundPrompt",
      currentValues: {
        turnaroundPrompt:
          promptDrafts[target.id] ?? target.turnaroundPrompt ?? target.visualDescription ?? "",
      },
      onApply: async (_field, value) => {
        const saved = await onSave(target.id, { turnaroundPrompt: value });
        if (saved) setPromptDrafts((current) => ({ ...current, [target.id]: value }));
        return saved;
      },
    });
  }

  function startNegativePromptEdit(target: CharacterRecord) {
    onStartAIEdit({
      kind: "character",
      assetId: target.id,
      title: `人物图片排除项 · ${target.name}`,
      field: "negativePrompt",
      currentValues: {
        negativePrompt: negativePromptDrafts[target.id] ?? target.negativePrompt ?? "",
      },
      onApply: async (_field, value) => {
        const saved = await onSave(target.id, { negativePrompt: value });
        if (saved) setNegativePromptDrafts((current) => ({ ...current, [target.id]: value }));
        return saved;
      },
    });
  }

  if (!character) {
    return (
      <div className="character-image-workspace">
        <div className="empty-panel">
          <Palette size={22} />
          先在文本创作模块生成并确认人物档案，再来生成三视图。
        </div>
      </div>
    );
  }

  const prompt =
    promptDrafts[character.id] ?? character.turnaroundPrompt ?? character.visualDescription ?? "";
  const negativePrompt = negativePromptDrafts[character.id] ?? character.negativePrompt ?? "";
  const hasUnsavedChanges =
    prompt !== (character.turnaroundPrompt ?? character.visualDescription ?? "") ||
    negativePrompt !== (character.negativePrompt ?? "");
  const isGenerating = busy === `character-${character.id}`;
  const characterIndex = Math.max(
    0,
    characters.findIndex((item) => item.id === character.id),
  );

  return (
    <div className="character-image-workspace">
      <div className="image-roster-layout">
        <aside className="image-roster" aria-label="人物目录">
          <div className="image-roster-heading">
            <b>人物目录</b>
            <span>
              {readyCount} / {characters.length}
            </span>
          </div>
          <ul className="image-roster-list">
            {characters.map((item, index) => {
              const isActive = item.id === character.id;
              return (
                <li key={item.id}>
                  <Button
                    unstyled
                    type="button"
                    className={isActive ? "is-active" : ""}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => setActiveCharacterId(item.id)}
                  >
                    <span className="image-roster-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="image-roster-copy">
                      <b>{item.name}</b>
                      <small>{item.imagePath ? "三视图已生成" : "待生成"}</small>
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
              <h3>{character.name}</h3>
              <p className="image-detail-meta">
                <span className="image-detail-role">{shortCharacterRole(character.role)}</span>
                <span className="image-detail-meta-sep" aria-hidden="true">
                  ·
                </span>
                <span className={`image-detail-status${character.imagePath ? " is-ready" : ""}`}>
                  {character.imagePath ? "三视图已生成" : "尚未生成三视图"}
                </span>
              </p>
            </div>
            <div className="image-detail-actions">
              <Button
                variant="ghost"
                size="sm"
                type="button"
                onClick={() => setHistoryOpen((open) => !open)}
              >
                <HistoryIcon size={13} />
                版本记录
              </Button>
              <Button
                variant="default"
                size="sm"
                type="button"
                onClick={() => onGenerate("character", character.id)}
                disabled={!imageConnected || taskActive || isGenerating}
              >
                <ImagePlus size={14} />
                {isGenerating ? "生成中…" : character.imagePath ? "重新生成" : "生成三视图"}
              </Button>
            </div>
          </header>

          <div className="image-detail-scroll">
            {!imageConnected ? (
              <div className="inline-notice">
                <ImagePlus size={15} />
                <span>图片模型尚未连接。连接后可为每个角色单独生成或重做三视图。</span>
                <Button variant="default" size="default" onClick={onConfigure}>
                  配置图像模型 <ArrowRight size={13} />
                </Button>
              </div>
            ) : null}

            {historyOpen ? (
              <AssetHistoryPanel
                assetId={character.id}
                title={`${character.name} 图片版本`}
                onLoad={onLoadRevisions}
                onRestore={onRestoreRevision}
              />
            ) : null}

            <div className="character-image-stage">
              <div
                className={`character-image-preview${character.imagePath ? " has-media" : " is-empty"} character-visual-${characterIndex % 4}`}
              >
                {character.imagePath ? (
                  <Image
                    width={1536}
                    height={1024}
                    sizes="(max-width: 900px) 100vw, min(52vw, 520px)"
                    unoptimized
                    className="character-image-preview-media"
                    src={mediaUrl(character.imagePath)}
                    alt={`${character.name} 三视图`}
                  />
                ) : (
                  <div className="character-not-generated">
                    <div className="character-turnaround-slots" aria-hidden="true">
                      <span>正面</span>
                      <span>侧面</span>
                      <span>背面</span>
                    </div>
                    <b>尚未生成三视图</b>
                    <span>生成后将在此展示正、侧、背造型，供分镜保持人物一致。</span>
                  </div>
                )}
              </div>

              <section className="character-image-inspector" aria-label="生成设定">
                <header className="character-image-inspector-head">
                  <div>
                    <b>生成设定</b>
                    <small>{hasUnsavedChanges ? "有未保存修改" : "提示词与排除项"}</small>
                  </div>
                  <div className="image-detail-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => void savePrompt(character)}
                      disabled={!hasUnsavedChanges || busy === `save-character-${character.id}`}
                    >
                      <Check size={13} />
                      {busy === `save-character-${character.id}` ? "保存中…" : "保存"}
                    </Button>
                  </div>
                </header>

                {character.visualDescription.trim() ? (
                  <Collapsible className="character-image-appearance">
                    <CollapsibleTrigger className="character-image-appearance-trigger">
                      <span>外观摘要</span>
                      <small>来自人物档案</small>
                      <ChevronRight size={14} aria-hidden="true" />
                    </CollapsibleTrigger>
                    <p>{character.visualDescription}</p>
                  </Collapsible>
                ) : null}

                <div className="character-image-prompt-grid">
                  <div className="character-image-prompt">
                    <div className="character-image-field-heading">
                      <Label htmlFor={`turnaround-prompt-${character.id}`}>三视图提示词</Label>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => startPromptEdit(character)}
                      >
                        <WandSparkles size={13} /> AI 调整
                      </Button>
                    </div>
                    <Textarea
                      id={`turnaround-prompt-${character.id}`}
                      value={prompt}
                      onChange={(event) =>
                        setPromptDrafts((current) => ({
                          ...current,
                          [character.id]: event.target.value,
                        }))
                      }
                      placeholder="补充正面、侧面、背面造型与一致性要求"
                    />
                  </div>
                  <div className="character-image-prompt">
                    <div className="character-image-field-heading">
                      <Label htmlFor={`negative-prompt-${character.id}`}>排除项</Label>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => startNegativePromptEdit(character)}
                      >
                        <WandSparkles size={13} /> AI 调整
                      </Button>
                    </div>
                    <Textarea
                      id={`negative-prompt-${character.id}`}
                      value={negativePrompt}
                      onChange={(event) =>
                        setNegativePromptDrafts((current) => ({
                          ...current,
                          [character.id]: event.target.value,
                        }))
                      }
                      placeholder="不希望出现的造型、色彩或构图"
                    />
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
