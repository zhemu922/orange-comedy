"use client";

import { SkillStageBar } from "./skill-stage-bar";
import { SkillViewer } from "./skill-viewer";
import type { SkillStage } from "./skill-types";
import { creativeSkills } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skill-definition";
import { useMemo, useState } from "react";

export default function SkillsWorkspace({ skills }: { skills: SkillDefinition[] }) {
  const stages = creativeSkills as readonly SkillStage[];
  const builtins = useMemo(() => skills.filter((skill) => skill.source === "builtin"), [skills]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const fallbackId = builtins.find((skill) => skill.role === "core")?.id ?? builtins[0]?.id ?? "";
  const activeId =
    selectedId && builtins.some((skill) => skill.id === selectedId) ? selectedId : fallbackId;
  const selected = builtins.find((skill) => skill.id === activeId) ?? null;

  function chooseSkill(id: string) {
    setSelectedId(id);
  }

  function chooseStage(stageId: SkillStage["id"]) {
    const stageCore = builtins.find((skill) => skill.stageId === stageId && skill.role === "core");
    const fallback = builtins.find((skill) => skill.stageId === stageId);
    const next = stageCore ?? fallback;
    if (next) setSelectedId(next.id);
  }

  return (
    <section className="skills-workspace">
      <header className="skill-hero">
        <div className="skill-hero-copy">
          <p className="skill-hero-kicker">OrangeComedy · 内置技能</p>
          <div className="skill-hero-title-row">
            <h1>Skills 工作台</h1>
            <span className="skill-hero-badge">只读</span>
          </div>
          <p className="skill-hero-lede">
            创作按五个制作阶段自动加载这些方法。这里只供查阅，不能修改。
          </p>
        </div>
      </header>

      <SkillStageBar
        skills={builtins}
        stages={stages}
        selectedId={activeId}
        activeStageId={selected?.stageId ?? ""}
        onChoose={chooseSkill}
        onChooseStage={chooseStage}
      />

      <SkillViewer selected={selected} />
    </section>
  );
}
