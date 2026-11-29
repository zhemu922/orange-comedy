"use client";
import { Welcome } from "@/components/creation/creation-home-view";
import { type CreationPresetId } from "@/components/creation/creation-presets";
import { usePageActivity } from "@/components/workspace/use-page-activity";
import { useWorkspaceActions } from "@/components/workspace/use-workspace-actions";
import { WorkspaceLoading } from "@/components/workspace/workspace-loading";
import { useWorkspace } from "@/components/workspace/workspace-provider";
import { workspacePaths } from "@/lib/workspace-routes";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCreativeSession } from "./session-api";
export function CreationHome() {
  const { providers, refreshCreativeSessions, setError } = useWorkspace();
  const { openSettings } = useWorkspaceActions();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const active = usePageActivity();
  async function start(preset?: CreationPresetId) {
    if (creating) return;
    setCreating(true);
    try {
      const session = await createCreativeSession(preset);
      await refreshCreativeSessions();
      if (!active.current) return;
      router.push(workspacePaths.session(session.id));
    } catch (e) {
      if (!active.current) return;
      setError(e instanceof Error ? e.message : "创建会话失败");
      setCreating(false);
    }
  }
  return (
    <div className="module-view">
      {creating ? (
        <WorkspaceLoading />
      ) : (
        <Welcome
          providers={providers}
          onNew={(preset) => void start(preset)}
          onConfigure={() => openSettings("text")}
        />
      )}
    </div>
  );
}
