"use client";

import type { CreativeSkillId } from "@/lib/skill-catalog";
import type { SkillDefinition } from "@/lib/skill-definition";
import { BookOpenText } from "lucide-react";
import { useEffect, useRef } from "react";
import { stageIcons } from "./skill-stage-icons";

type SkillViewerProps = {
  selected: SkillDefinition | null;
};

function roleLabel(skill: SkillDefinition): string {
  if (skill.role === "specialist") return "加强专项";
  return "阶段核心";
}

export function SkillViewer({ selected }: SkillViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }, [selected?.id]);

  if (!selected) {
    return (
      <section className="skill-viewer-card" aria-live="polite">
        <div className="skill-viewer-empty">
          <BookOpenText size={28} strokeWidth={1.5} aria-hidden="true" />
          <b>选择一份技能</b>
          <span>先选制作阶段，再查看核心或专项正文。</span>
        </div>
      </section>
    );
  }

  const body = selected.baseInstructions || selected.instructions;
  const loadLabel = selected.role === "specialist" ? "按任务匹配叠加" : "进入阶段时作为基线";
  const StageIcon = stageIcons[selected.stageId as CreativeSkillId] ?? BookOpenText;

  return (
    <section className="skill-viewer-card" aria-labelledby="skill-viewer-title">
      <div key={selected.id} className="skill-viewer-pane" ref={scrollRef}>
        <header className="skill-viewer-heading">
          <div className="skill-viewer-mark" aria-hidden="true">
            <StageIcon size={20} strokeWidth={1.75} />
          </div>
          <div className="skill-viewer-heading-body">
            <div className="skill-viewer-title-row">
              <h2 id="skill-viewer-title">{selected.name}</h2>
              <span className="skill-viewer-role">{roleLabel(selected)}</span>
            </div>
            <p className="skill-viewer-summary">{selected.description}</p>
            <dl className="skill-viewer-facts">
              <div>
                <dt>执行角色</dt>
                <dd>{selected.agent}</dd>
              </div>
              <div>
                <dt>加载方式</dt>
                <dd>{loadLabel}</dd>
              </div>
            </dl>
          </div>
        </header>

        <article className="skill-viewer-article">
          <div className="skill-viewer-article-label">
            <span>技能正文</span>
            <small>创作时自动注入</small>
          </div>
          <pre className="skill-instructions-preview">{body}</pre>
          <footer className="skill-viewer-footnote">
            内置技能随应用发布；流水线按阶段与任务上下文自动选用。
          </footer>
        </article>
      </div>
    </section>
  );
}
