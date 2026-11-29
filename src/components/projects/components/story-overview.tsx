"use client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EpisodeOutlineList } from "./episode-outline-list";

import type { AIEditRequest } from "@/components/chat/chat-types";
import type { ProjectBundle, StoryBible } from "@/lib/types";
import { ChevronRight, Pencil, Save, ScanEye, WandSparkles } from "lucide-react";
import { useState } from "react";

export function TextOverview({
  bundle,
  scriptDrafts,
  onSelectEpisode,
  onSaveStoryBible,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  scriptDrafts: Record<string, string>;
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
      <EpisodeOutlineList
        episodes={bundle.episodes}
        scriptDrafts={scriptDrafts}
        onSelectEpisode={onSelectEpisode}
        onStartAIEdit={onStartAIEdit}
      />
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
