"use client";
import { Button } from "@/components/ui/button";
import { SkillEditor } from "./skill-editor";
import { SkillLibrary } from "./skill-library";
import type { SkillDraft, SkillStage } from "./skill-types";
import { SkillsWorkflowOverview } from "./skills-workflow-overview";
import { UpstreamSkillCatalog } from "./upstream-skill-catalog";
import { api } from "@/components/client-api";
import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";
import { FilePlus2, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";

export default function SkillsWorkspace({
  skills,
  onSkillsChange,
  onNotice,
  onError,
}: {
  skills: SkillDefinition[];
  onSkillsChange: (skills: SkillDefinition[]) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<SkillDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const stages = creativeSkills as readonly SkillStage[];
  const selected =
    skills.find((skill) => skill.id === selectedId) ??
    skills.find((skill) => skill.active) ??
    skills[0] ??
    null;
  const panelDraft = editing
    ? draft
    : selected
      ? {
          id: selected.id,
          stageId: selected.stageId,
          name: selected.name,
          agent: selected.agent,
          description: selected.description,
          instructions: selected.instructions,
        }
      : null;

  const activeCount = skills.filter((skill) => skill.active).length;

  function chooseSkill(id: string) {
    setEditing(false);
    setSelectedId(id);
  }

  function startNewSkill(stageId: SkillStage["id"] = stages[0].id) {
    setSelectedId("");
    setEditing(true);
    setDraft({
      id: "",
      stageId,
      name: "新建自定义 Skill",
      agent: "自定义创作 Agent",
      description: "为这个创作环节定义专属职责。",
      instructions:
        "请为本模块补充创作偏好、表达风格或额外检查项。不要覆盖内置 Skill 的输出结构、质量门槛与连续性要求。",
    });
  }

  function duplicateSelected() {
    if (!selected) return;
    setDraft({
      ...selected,
      id: "",
      name: selected.name + "（自定义）",
      instructions:
        selected.customInstructions ||
        "补充本模块的专属偏好、表达风格或额外检查项。\n\n请勿改写内置规范、当前任务要求或 JSON 输出结构。",
    });
    setEditing(true);
  }

  async function saveSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    onError("");
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: draft.id ? "update" : "create", ...draft }),
      });
      const savedSkill = draft.id
        ? result.skills.find((skill) => skill.id === draft.id)
        : result.skills.find(
            (skill) => skill.stageId === draft.stageId && skill.source === "custom" && skill.active,
          );
      onSkillsChange(result.skills);
      setSelectedId(savedSkill?.id ?? "");
      setEditing(false);
      onNotice(
        savedSkill
          ? "「" + savedSkill.name + "」已保存" + (savedSkill.active ? "并设为当前版本。" : "。")
          : "Skill 已保存。",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : "Skill 保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function activateSkill(skill: SkillDefinition) {
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: "activate", id: skill.id }),
      });
      onSkillsChange(result.skills);
      onNotice(
        "「" +
          skill.name +
          "」已设为「" +
          (stages.find((stage) => stage.id === skill.stageId)?.name ?? "工作流") +
          "」模块当前使用的 Skill。",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : "无法启用该 Skill");
    }
  }

  async function removeSkill(skill: SkillDefinition) {
    if (
      skill.source !== "custom" ||
      !window.confirm("确定删除「" + skill.name + "」吗？此操作不会影响已保存的项目运行记录。")
    )
      return;
    try {
      const result = await api<{ skills: SkillDefinition[] }>("/api/skills", {
        method: "POST",
        body: JSON.stringify({ action: "delete", id: skill.id }),
      });
      const fallback = result.skills.find((item) => item.stageId === skill.stageId && item.active);
      onSkillsChange(result.skills);
      setSelectedId(fallback?.id ?? "");
      setEditing(false);
      onNotice("「" + skill.name + "」已删除；该模块已切回默认 Skill。");
    } catch (error) {
      onError(error instanceof Error ? error.message : "无法删除 Skill");
    }
  }

  function editSelectedSkill(skill: SkillDefinition) {
    setDraft({
      id: skill.id,
      stageId: skill.stageId,
      name: skill.name,
      agent: skill.agent,
      description: skill.description,
      instructions: skill.customInstructions ?? "",
    });
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    if (!selected && skills[0]) setSelectedId(skills[0].id);
  }
  function patchDraft(patch: Partial<SkillDraft>) {
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }

  return (
    <section className="skills-workspace">
      <header className="module-heading skill-module-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-mark" /> 创作模块 <span className="eyebrow-divider">·</span>{" "}
            PROMPT LIBRARY
          </div>
          <h1>Skills 工作台</h1>
          <p>
            按制作环节组织 Agent 能力。每个环节都有一个当前生效版本，创建自定义 Skill
            后可以随时切换。
          </p>
        </div>
        <Button variant="default" onClick={() => startNewSkill(selected?.stageId ?? stages[0].id)}>
          <FilePlus2 size={16} /> 新建自定义 Skill
        </Button>
      </header>

      <SkillsWorkflowOverview
        stages={stages}
        skills={skills}
        activeCount={activeCount}
        onChoose={chooseSkill}
      />

      <UpstreamSkillCatalog />

      <div className="skill-manager">
        <SkillLibrary
          skills={skills}
          stages={stages}
          selected={selected}
          selectedId={selectedId}
          editing={editing}
          onChoose={chooseSkill}
          onCreate={startNewSkill}
        />

        <SkillEditor
          selected={selected}
          panelDraft={panelDraft}
          draft={draft}
          editing={editing}
          saving={saving}
          stages={stages}
          onPatchDraft={patchDraft}
          onSave={saveSkill}
          onCancel={cancelEditing}
          onActivate={(skill) => void activateSkill(skill)}
          onRemove={(skill) => void removeSkill(skill)}
          onDuplicate={duplicateSelected}
          onEdit={editSelectedSkill}
        />
      </div>
      <div className="skill-module-footnote">
        <ShieldCheck size={14} />
        <span>
          技能配置只影响之后启动的任务；既有项目和运行记录保持不变。自定义 Skill
          与项目数据一起保存在本地 SQLite。
        </span>
      </div>
    </section>
  );
}
