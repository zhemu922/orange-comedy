"use client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Textarea } from "@/components/ui/textarea";

import type { AIEditRequest } from "@/components/chat/chat-types";
import type { ProjectBundle, StoryBible } from "@/lib/types";
import { ChevronRight, Pencil, Save, ScanEye, WandSparkles, X } from "lucide-react";
import { useState } from "react";

const storyBibleFields: Array<{
  key: keyof StoryBible;
  label: string;
  placeholder: string;
}> = [
  {
    key: "logline",
    label: "一句话梗概",
    placeholder: "用一句话概括主角、目标与核心冲突。",
  },
  {
    key: "seasonArc",
    label: "整季主线与起伏",
    placeholder: "梳理主角变化、关键冲突、阶段转折与结局走向。",
  },
  {
    key: "world",
    label: "世界规则",
    placeholder: "补充故事发生的时代背景、运行规则与重要限制。",
  },
  {
    key: "visualContract",
    label: "视觉风格与制作约束",
    placeholder: "说明画面风格、场景基调和制作连续性要求。",
  },
  {
    key: "audience",
    label: "目标受众",
    placeholder: "描述目标观众及他们期待的观看体验。",
  },
];

export function TextOverview({
  bundle,
  onSaveStoryBible,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  onSaveStoryBible: (storyBible: StoryBible) => Promise<boolean>;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [editingField, setEditingField] = useState<keyof StoryBible | null>(null);
  const [fieldDraft, setFieldDraft] = useState("");
  const [savingField, setSavingField] = useState(false);

  function getStoryBible(): StoryBible {
    return {
      logline: bundle.storyBible?.logline || bundle.direction || "",
      world: bundle.storyBible?.world || "",
      seasonArc: bundle.storyBible?.seasonArc || "",
      visualContract: bundle.storyBible?.visualContract || bundle.visualStyle || "",
      audience: bundle.storyBible?.audience || "",
    };
  }

  async function saveField(field: keyof StoryBible) {
    setSavingField(true);
    const saved = await onSaveStoryBible({ ...getStoryBible(), [field]: fieldDraft });
    if (saved) setEditingField(null);
    setSavingField(false);
  }

  function startStoryBibleAI(field: keyof StoryBible, title: string) {
    const source = getStoryBible();
    onStartAIEdit({
      kind: "storyBible",
      assetId: bundle.id,
      title,
      field,
      currentValues: { ...source },
      onApply: async (key, value) => {
        const next = { ...source, [key]: value };
        return onSaveStoryBible(next);
      },
    });
  }
  const storyBible = getStoryBible();

  return (
    <div className="overview-content">
      <section className="story-plan-card">
        <div className="story-bible-grid">
          {storyBibleFields.map(({ key, label, placeholder }) => {
            const value = storyBible[key];
            const isEditing = editingField === key;

            return (
              <article className="story-bible-field" key={key}>
                <header className="story-bible-field-header">
                  <h3>{label}</h3>
                  {isEditing ? (
                    <div className="story-bible-edit-actions">
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={`取消编辑${label}`}
                        title="取消编辑"
                        onClick={() => setEditingField(null)}
                        disabled={savingField}
                      >
                        <X size={15} />
                      </Button>
                      <Button
                        variant="default"
                        size="sm"
                        type="button"
                        onClick={() => void saveField(key)}
                        disabled={savingField}
                      >
                        <Save size={13} />
                        {savingField ? "保存中…" : "保存"}
                      </Button>
                    </div>
                  ) : (
                    <div className="story-bible-field-actions">
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => startStoryBibleAI(key, label)}
                        disabled={Boolean(editingField)}
                      >
                        <WandSparkles size={13} />
                        AI调整
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={`编辑${label}`}
                        title={`编辑${label}`}
                        onClick={() => {
                          setFieldDraft(value);
                          setEditingField(key);
                        }}
                        disabled={Boolean(editingField)}
                      >
                        <Pencil size={14} />
                      </Button>
                    </div>
                  )}
                </header>
                {isEditing ? (
                  <Textarea
                    aria-label={`编辑${label}`}
                    className="story-bible-field-editor"
                    rows={key === "seasonArc" || key === "logline" ? 5 : 3}
                    value={fieldDraft}
                    placeholder={placeholder}
                    onChange={(event) => setFieldDraft(event.target.value)}
                  />
                ) : (
                  <p className={value ? undefined : "is-empty"}>{value || placeholder}</p>
                )}
              </article>
            );
          })}
        </div>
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
