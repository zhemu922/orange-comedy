"use client";
import SkillsWorkspace from "@/components/skills/skills-workspace";
import { useWorkspace } from "@/components/workspace/workspace-provider";
export function SkillsPage() {
  const { skills, setSkills, setNotice, setError } = useWorkspace();
  return (
    <div className="module-view">
      <SkillsWorkspace
        skills={skills}
        onSkillsChange={setSkills}
        onNotice={setNotice}
        onError={setError}
      />
    </div>
  );
}
