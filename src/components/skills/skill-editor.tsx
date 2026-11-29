import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { SkillDefinition } from "@/lib/skills";
import { Check, CircleCheck, Layers3, PenLine, Plus, Save, Trash2 } from "lucide-react";
import type { FormEvent } from "react";
import type { SkillDraft, SkillStage } from "./skill-types";

type SkillEditorProps = {
  selected: SkillDefinition | null;
  panelDraft: SkillDraft | null;
  draft: SkillDraft | null;
  editing: boolean;
  saving: boolean;
  stages: readonly SkillStage[];
  onPatchDraft: (patch: Partial<SkillDraft>) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  onActivate: (skill: SkillDefinition) => void;
  onRemove: (skill: SkillDefinition) => void;
  onDuplicate: () => void;
  onEdit: (skill: SkillDefinition) => void;
};

export function SkillEditor({
  selected,
  panelDraft,
  draft,
  editing,
  saving,
  stages,
  onPatchDraft,
  onSave,
  onCancel,
  onActivate,
  onRemove,
  onDuplicate,
  onEdit,
}: SkillEditorProps) {
  const patchDraft = onPatchDraft;
  const saveSkill = onSave;
  const cancelEditing = onCancel;
  const activateSkill = onActivate;
  const removeSkill = onRemove;
  const duplicateSelected = onDuplicate;

  return (
    <section className="skill-editor-card">
      {!panelDraft ? (
        <div className="skill-editor-empty">
          <Layers3 size={26} />
          <b>选择一个 Skill 模块</b>
          <span>查看当前使用版本，或新建自定义 Skill。</span>
        </div>
      ) : (
        <>
          <div className="skill-editor-heading">
            <div>
              <div className="skill-editor-kicker">
                <span>
                  {stages.find((stage) => stage.id === panelDraft.stageId)?.name ?? "工作流模块"}
                </span>
                <span>·</span>
                <span>
                  {panelDraft.id
                    ? selected?.source === "custom"
                      ? "自定义 Skill"
                      : "内置 Skill"
                    : "新版本草稿"}
                </span>
              </div>
              <h2>
                {editing
                  ? panelDraft.id
                    ? "编辑自定义 Skill"
                    : "创建 Skill 版本"
                  : panelDraft.name}
              </h2>
              <p>
                {editing
                  ? "自定义内容会叠加在内置规范之上；阶段要求与输出结构始终优先。"
                  : selected?.description}
              </p>
            </div>
            {selected?.active && !editing && (
              <span className="skill-live-badge">
                <CircleCheck size={14} /> 当前执行版本
              </span>
            )}
          </div>

          {editing && draft ? (
            <form className="skill-edit-form" onSubmit={saveSkill}>
              <div className="skill-form-grid">
                <Label>
                  <span>所属工作流模块</span>
                  <Select
                    value={draft.stageId}
                    onValueChange={(value) =>
                      patchDraft({ stageId: value as SkillDefinition["stageId"] })
                    }
                  >
                    <SelectTrigger aria-label="所属工作流模块">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {stages.map((stage) => (
                        <SelectItem key={stage.id} value={stage.id}>
                          {stage.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Label>
                <Label>
                  <span>Skill 名称</span>
                  <Input
                    value={draft.name}
                    maxLength={60}
                    onChange={(event) => patchDraft({ name: event.target.value })}
                    required
                  />
                </Label>
                <Label>
                  <span>Agent 角色</span>
                  <Input
                    value={draft.agent}
                    maxLength={60}
                    onChange={(event) => patchDraft({ agent: event.target.value })}
                    required
                  />
                </Label>
                <Label>
                  <span>功能简介</span>
                  <Input
                    value={draft.description}
                    maxLength={240}
                    onChange={(event) => patchDraft({ description: event.target.value })}
                    required
                  />
                </Label>
              </div>
              <Label className="skill-instructions-label">
                <span>
                  自定义补充指令 <small>只添加偏好，不替代固定规范 · 最多 20,000 字符</small>
                </span>
                <Textarea
                  value={draft.instructions}
                  maxLength={20_000}
                  onChange={(event) => patchDraft({ instructions: event.target.value })}
                  required
                />
              </Label>
              <div className="skill-editor-actions">
                <span>内置输出结构、质量规则和当前任务范围始终保留。</span>
                <div>
                  <Button variant="ghost" type="button" onClick={cancelEditing}>
                    取消
                  </Button>
                  <Button variant="default" type="submit" disabled={saving}>
                    <Save size={15} /> {saving ? "保存中…" : "保存并启用"}
                  </Button>
                </div>
              </div>
            </form>
          ) : selected ? (
            <>
              <div className="skill-detail-grid">
                <div>
                  <span>执行角色</span>
                  <b>{selected.agent}</b>
                </div>
                <div>
                  <span>所属模块</span>
                  <b>{stages.find((stage) => stage.id === selected.stageId)?.name}</b>
                </div>
                <div>
                  <span>版本类型</span>
                  <b>{selected.source === "custom" ? "自定义" : "内置默认"}</b>
                </div>
              </div>
              {selected.source === "custom" ? (
                <>
                  <div className="skill-readonly-label">
                    <span>固定内置规范</span>
                    <small>始终执行，不受自定义 Skill 覆盖</small>
                  </div>
                  <pre className="skill-instructions-preview">{selected.baseInstructions}</pre>
                  <div className="skill-readonly-label">
                    <span>自定义补充指令</span>
                    <small>仅在与固定规范兼容时生效</small>
                  </div>
                  <pre className="skill-instructions-preview skill-custom-instructions-preview">
                    {selected.customInstructions || "（没有额外补充；使用内置规范）"}
                  </pre>
                </>
              ) : (
                <>
                  <div className="skill-readonly-label">
                    <span>固定内置规范</span>
                    <small>此模块的基础规则</small>
                  </div>
                  <pre className="skill-instructions-preview">{selected.baseInstructions}</pre>
                </>
              )}
              <div className="skill-editor-actions">
                <span>
                  {selected.active
                    ? "固定规范与自定义补充会用于之后启动的任务。"
                    : "切换版本只影响之后新启动的任务。"}
                </span>
                <div>
                  {selected.source === "custom" ? (
                    <>
                      <Button
                        size="default"
                        variant="destructive"
                        type="button"
                        className="skill-delete-button"
                        onClick={() => void removeSkill(selected)}
                      >
                        <Trash2 size={14} /> 删除
                      </Button>
                      <Button variant="outline" type="button" onClick={() => onEdit(selected)}>
                        <PenLine size={14} /> 编辑
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" type="button" onClick={duplicateSelected}>
                      <Plus size={14} /> 复制并自定义
                    </Button>
                  )}
                  {!selected.active && (
                    <Button
                      variant="default"
                      type="button"
                      onClick={() => void activateSkill(selected)}
                    >
                      <Check size={14} /> 设为当前使用
                    </Button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="skill-editor-empty">
              <Layers3 size={26} />
              <b>新建自定义 Skill</b>
              <span>填写角色指令，并指定它服务的工作流模块。</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
