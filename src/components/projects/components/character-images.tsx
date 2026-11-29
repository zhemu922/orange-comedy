"use client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { AssetHistoryPanel } from "@/components/projects/components/asset-history-panel";
import { mediaUrl } from "@/lib/display-format";
import type { AssetRevisionRecord, CharacterRecord } from "@/lib/types";
import { ArrowRight, History as HistoryIcon, ImagePlus, Palette, WandSparkles } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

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
