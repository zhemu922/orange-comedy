"use client";
import { TrashWorkspace } from "@/components/projects/components/trash-workspace";
import { useWorkspaceActions } from "@/components/workspace/use-workspace-actions";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
export function TrashPage() {
  const { trashedProjects } = useWorkspace();
  const { restoreProject, permanentlyDeleteProject } = useWorkspaceActions();
  const router = useRouter();
  return (
    <div className="module-view">
      <TrashWorkspace
        projects={trashedProjects}
        onRestore={restoreProject}
        onDelete={permanentlyDeleteProject}
        onBack={() => router.push(workspacePaths.projects)}
      />
    </div>
  );
}
