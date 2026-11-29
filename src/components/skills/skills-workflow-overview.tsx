import { Button } from "@/components/ui/button";
import { Bot, ChevronRight, CircleCheck } from "lucide-react";
import type { SkillDefinition } from "@/lib/skills";
import type { SkillStage } from "./skill-types";

type SkillsWorkflowOverviewProps = {
  stages: readonly SkillStage[];
  skills: SkillDefinition[];
  activeCount: number;
  onChoose: (id: string) => void;
};

export function SkillsWorkflowOverview({
  stages,
  skills,
  activeCount,
  onChoose,
}: SkillsWorkflowOverviewProps) {
  const customCount = skills.filter((skill) => skill.source === "custom").length;

  return (
    <>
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
                onClick={() => activeSkill && onChoose(activeSkill.id)}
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
    </>
  );
}
