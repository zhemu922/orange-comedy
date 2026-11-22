"use client";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  CircleCheck,
  FilePlus2,
  Layers3,
  LoaderCircle,
  PenLine,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { creativeSkills, upstreamSkillReuse } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skills";
import { api } from "@/components/client-api";

type SkillDraft = Pick<
  SkillDefinition,
  "id" | "stageId" | "name" | "agent" | "description" | "instructions"
>;
type SkillStage = (typeof creativeSkills)[number];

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

  const customCount = skills.filter((skill) => skill.source === "custom").length;
  const activeCount = skills.filter((skill) => skill.active).length;

  function chooseSkill(id: string) {
    setEditing(false);
    setSelectedId(id);
  }

  function startNewSkill(stageId = stages[0].id) {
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

      <div className="skill-stat-grid">
        <article>
          <span>工作流模块</span>
          <b>{stages.length}</b>
          <small>故事到连续性审稿</small>
        </article>
        <article>
          <span>当前生效</span>
          <b>
            {activeCount}
            <small> / {stages.length}</small>
          </b>
          <small>每个环节独立选择</small>
        </article>
        <article>
          <span>我的 Skill</span>
          <b>{customCount}</b>
          <small>保存在本地数据库</small>
        </article>
      </div>

      <section className="skill-flow-module">
        <div className="module-section-heading">
          <div>
            <span>工作流总览</span>
            <h2>从创意到可制作分镜</h2>
          </div>
          <span className="skill-current-note">
            <CircleCheck size={14} /> 当前执行配置
          </span>
        </div>
        <div className="skill-flow-grid">
          {stages.map((stage, index) => {
            const activeSkill = skills.find((skill) => skill.stageId === stage.id && skill.active);
            return (
              <Button
                key={stage.id}
                className="skill-flow-card"
                onClick={() => activeSkill && chooseSkill(activeSkill.id)}
              >
                <span className="skill-flow-index">{String(index + 1).padStart(2, "0")}</span>
                <span className="skill-flow-icon">
                  <Bot size={16} />
                </span>
                <span className="skill-flow-copy">
                  <small>{stage.agent}</small>
                  <b>{stage.name}</b>
                  <em>{activeSkill?.name ?? "读取中…"}</em>
                </span>
                <span className="skill-flow-active">
                  <i /> 生效中
                </span>
                {index < stages.length - 1 && (
                  <ChevronRight className="skill-flow-chevron" size={15} />
                )}
              </Button>
            );
          })}
        </div>
      </section>

      <section className="upstream-skill-module" aria-labelledby="upstream-skill-title">
        <div className="upstream-skill-heading">
          <div>
            <span>OPEN SOURCE SKILL SOURCES</span>
            <h2 id="upstream-skill-title">已接入的开源技能</h2>
            <p>
              五个生产阶段直接加载 drama-skills 的 MIT 原文；故事开发与剧本写作按需引用
              screenwriting-skills 的 26 项编剧方法，避免把无关技能全部注入同一轮。
            </p>
          </div>
          <div className="upstream-skill-links">
            <a href="https://github.com/zenstory-ai/drama-skills" target="_blank" rel="noreferrer">
              drama-skills <ArrowRight size={13} />
            </a>
            <a
              href="https://github.com/jtydhr88/screenwriting-skills"
              target="_blank"
              rel="noreferrer"
            >
              screenwriting-skills <ArrowRight size={13} />
            </a>
          </div>
        </div>
        <div className="upstream-skill-grid">
          {upstreamSkillReuse.map((item) => (
            <article className="upstream-skill-item" key={item.id}>
              <div className="upstream-skill-item-top">
                <b>{item.name}</b>
                <span
                  className={
                    item.integrated ? "upstream-status-integrated" : "upstream-status-limited"
                  }
                >
                  {item.integrated ? "方法已复用" : "功能暂不支持"}
                </span>
              </div>
              <small>
                {item.id} · {item.area}
              </small>
              <p>{item.detail}</p>
            </article>
          ))}
        </div>
        <div className="upstream-skill-license">
          许可：MIT <span>·</span> 原始许可与版权声明见{" "}
          <code>skills/licenses/zenstory-drama-skills-MIT.txt</code>
        </div>
      </section>

      <div className="skill-manager">
        <aside className="skill-library-card">
          <div className="skill-library-heading">
            <div>
              <span>SKILL LIBRARY</span>
              <b>技能库</b>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="icon-button"
              onClick={() => startNewSkill(selected?.stageId ?? stages[0].id)}
              aria-label="新建 Skill"
            >
              <Plus size={17} />
            </Button>
          </div>
          {!skills.length ? (
            <div className="skill-library-loading">
              <LoaderCircle className="spin" size={18} /> 正在读取技能库
            </div>
          ) : (
            stages.map((stage, stageIndex) => (
              <div className="skill-library-group" key={stage.id}>
                <div className="skill-library-group-title">
                  <span>{String(stageIndex + 1).padStart(2, "0")}</span>
                  <b>{stage.name}</b>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => startNewSkill(stage.id)}
                    aria-label={"为" + stage.name + "新建 Skill"}
                  >
                    <Plus size={13} />
                  </Button>
                </div>
                {skills
                  .filter((skill) => skill.stageId === stage.id)
                  .map((skill) => (
                    <Button
                      unstyled
                      variant="default"
                      size="default"
                      key={skill.id}
                      className={
                        "skill-library-item" +
                        (selected?.id === skill.id && (!editing || selectedId === skill.id)
                          ? " selected"
                          : "")
                      }
                      onClick={() => chooseSkill(skill.id)}
                    >
                      <span className="skill-library-item-icon">
                        <Bot size={15} />
                      </span>
                      <span className="skill-library-item-copy">
                        <b>{skill.name}</b>
                        <small>{skill.source === "custom" ? "自定义版本" : "内置默认"}</small>
                      </span>
                      {skill.active && <span className="skill-library-live">当前</span>}
                    </Button>
                  ))}
              </div>
            ))
          )}
        </aside>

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
                      {stages.find((stage) => stage.id === panelDraft.stageId)?.name ??
                        "工作流模块"}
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
                          <Button
                            variant="outline"
                            type="button"
                            onClick={() => {
                              setDraft({
                                id: selected.id,
                                stageId: selected.stageId,
                                name: selected.name,
                                agent: selected.agent,
                                description: selected.description,
                                instructions: selected.customInstructions ?? "",
                              });
                              setEditing(true);
                            }}
                          >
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
