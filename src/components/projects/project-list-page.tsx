"use client";
import { ProjectHome } from "@/components/projects/components/project-list-view";
import { type HomeFilter } from "@/components/projects/project-types";
import { useWorkspaceActions } from "@/components/workspace/use-workspace-actions";
import { WorkspaceLoading } from "@/components/workspace/workspace-loading";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
export function ProjectListPage() {
  const { projects, loading } = useWorkspace();
  const { moveProjectToTrash, restoreProject } = useWorkspaceActions();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<HomeFilter>("all");
  const visible = useMemo(
    () =>
      projects.filter(
        (p) =>
          `${p.title} ${p.direction} ${p.genre}`
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase()) &&
          (filter === "all" || p.status === filter),
      ),
    [projects, query, filter],
  );
  return (
    <div className="module-view">
      {loading ? (
        <WorkspaceLoading />
      ) : (
        <ProjectHome
          projects={visible}
          allProjects={projects}
          query={query}
          filter={filter}
          trash={false}
          onQueryChange={setQuery}
          onFilterChange={setFilter}
          onNew={() => router.push(workspacePaths.sessions)}
          onSelect={(p) => router.push(workspacePaths.project(p.id))}
          onTrash={moveProjectToTrash}
          onRestore={restoreProject}
        />
      )}
    </div>
  );
}
