import { Button } from "@/components/ui/button";
import type { SkillDefinition } from "@/lib/skill-definition";
import type { SkillStage } from "./skill-types";
import { stageIcons } from "./skill-stage-icons";

type SkillStageBarProps = {
  skills: SkillDefinition[];
  stages: readonly SkillStage[];
  selectedId: string;
  activeStageId: SkillStage["id"] | "";
  onChoose: (id: string) => void;
  onChooseStage: (stageId: SkillStage["id"]) => void;
};

export function SkillStageBar({
  skills,
  stages,
  selectedId,
  activeStageId,
  onChoose,
  onChooseStage,
}: SkillStageBarProps) {
  const activeCore = skills.find(
    (skill) => skill.stageId === activeStageId && skill.role === "core",
  );
  const specialists = skills.filter(
    (skill) => skill.stageId === activeStageId && skill.role === "specialist",
  );

  return (
    <div className="skill-stage-bar">
      <div className="skill-stage-tabs" role="tablist" aria-label="五个制作阶段">
        {stages.map((stage, index) => {
          const Icon = stageIcons[stage.id];
          const selected = activeStageId === stage.id;
          return (
            <Button
              unstyled
              type="button"
              role="tab"
              key={stage.id}
              id={`skill-stage-tab-${stage.id}`}
              className={"skill-stage-tab" + (selected ? " is-selected" : "")}
              aria-selected={selected}
              onClick={() => onChooseStage(stage.id)}
            >
              <Icon size={14} strokeWidth={1.75} aria-hidden="true" />
              <span className="skill-stage-tab-index">{String(index + 1).padStart(2, "0")}</span>
              <span className="skill-stage-tab-label">{stage.name}</span>
            </Button>
          );
        })}
      </div>

      {activeStageId ? (
        <div className="skill-focus-rail" role="tablist" aria-label="当前阶段技能">
          {activeCore ? (
            <Button
              unstyled
              type="button"
              role="tab"
              className={"skill-focus-chip" + (selectedId === activeCore.id ? " is-selected" : "")}
              aria-selected={selectedId === activeCore.id}
              onClick={() => onChoose(activeCore.id)}
            >
              {activeCore.name}
            </Button>
          ) : null}
          {specialists.map((skill) => (
            <Button
              unstyled
              type="button"
              role="tab"
              key={skill.id}
              className={"skill-focus-chip" + (selectedId === skill.id ? " is-selected" : "")}
              aria-selected={selectedId === skill.id}
              onClick={() => onChoose(skill.id)}
            >
              {skill.name}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
