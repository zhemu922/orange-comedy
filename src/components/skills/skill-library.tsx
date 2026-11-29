import { Button } from "@/components/ui/button";
import { Bot, LoaderCircle, Plus } from "lucide-react";
import type { SkillDefinition } from "@/lib/skills";
import type { SkillStage } from "./skill-types";

type SkillLibraryProps = {
  skills: SkillDefinition[];
  stages: readonly SkillStage[];
  selected: SkillDefinition | null;
  selectedId: string;
  editing: boolean;
  onChoose: (id: string) => void;
  onCreate: (stageId: SkillStage["id"]) => void;
};

export function SkillLibrary({
  skills,
  stages,
  selected,
  selectedId,
  editing,
  onChoose,
  onCreate,
}: SkillLibraryProps) {
  return (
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
          onClick={() => onCreate(selected?.stageId ?? stages[0].id)}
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
                onClick={() => onCreate(stage.id)}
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
                  onClick={() => onChoose(skill.id)}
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
  );
}
