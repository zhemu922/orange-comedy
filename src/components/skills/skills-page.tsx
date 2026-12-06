"use client";
import SkillsWorkspace from "@/components/skills/skills-workspace";
import { WorkspaceLoading } from "@/components/workspace/workspace-loading";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { useEffect, useState } from "react";

export function SkillsPage() {
  const { skills, setError, refreshSkills } = useWorkspace();
  const [loadFailed, setLoadFailed] = useState(false);
  const loading = skills.length === 0 && !loadFailed;

  useEffect(() => {
    if (skills.length > 0) return;
    const controller = new AbortController();
    void refreshSkills(controller.signal).catch((error) => {
      if (!controller.signal.aborted) {
        setLoadFailed(true);
        setError(error instanceof Error ? error.message : "Skill 列表加载失败");
      }
    });
    return () => controller.abort();
  }, [skills.length, refreshSkills, setError]);

  if (loading) {
    return <WorkspaceLoading />;
  }

  return (
    <div className="module-view">
      <SkillsWorkspace skills={skills} />
    </div>
  );
}
