"use client";

import { getMediaRetry } from "@/lib/creative-workflow";
import { api } from "@/components/client-api";

import type { ProjectData } from "@/components/projects/hooks/use-project-data";
import { useWorkspaceActions } from "@/components/workspace/use-workspace-actions";
import { useWorkspace } from "@/components/workspace/workspace-provider";

export function useProjectGeneration(data: ProjectData) {
  const {
    bundle,
    activeJobId,
    setActiveJobId,
    setActiveJobProjectId,
    latestJob,
    latestCreativeJob,
    latestFailedResumeStage,
    loadProject,
    setBusy,
    scriptDrafts,
    setScriptDrafts,
  } = data;
  const { setError, setNotice, refreshProjects } = useWorkspace();
  const { handleMissingModel } = useWorkspaceActions();
  async function regenerate() {
    if (!bundle || activeJobId) return;
    const hasExistingWork =
      bundle.episodes.some((episode) => episode.script.trim()) ||
      bundle.characters.length > 0 ||
      bundle.shots.length > 0;
    const hasUnsavedDraft = bundle.episodes.some(
      (episode) =>
        scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script,
    );
    if (
      (hasExistingWork || hasUnsavedDraft) &&
      !window.confirm(
        `重新生成会重建项目的剧本、人物与分镜，手动修改的剧本也可能被覆盖。${hasUnsavedDraft ? "当前还有未保存的剧本草稿，" : ""}请先导出或复制需要保留的内容。仍要继续吗？`,
      )
    )
      return;
    setBusy("generation");
    setError("");
    setNotice("");
    try {
      const result = await api<{ jobId: string }>(`/api/projects/${bundle.id}/generate`, {
        method: "POST",
      });
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice("已开始重新生成创作资产。");
      setScriptDrafts((current) => {
        const next = { ...current };
        bundle.episodes.forEach((episode) => delete next[episode.id]);
        return next;
      });
      await loadProject(bundle.id);
      await refreshProjects();
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法启动生成任务");
      setBusy("");
    }
  }

  async function resumeGeneration() {
    if (!bundle || !latestCreativeJob || activeJobId || !latestFailedResumeStage) return;
    setBusy("generation");
    setError("");
    setNotice("");
    try {
      const savedDraftIds: string[] = [];
      for (const episode of bundle.episodes) {
        const draft = scriptDrafts[episode.id];
        if (draft !== undefined && draft !== episode.script) {
          await api(`/api/episodes/${episode.id}`, {
            method: "PATCH",
            body: JSON.stringify({ script: draft }),
          });
          savedDraftIds.push(episode.id);
        }
      }
      const result = await api<{ jobId: string; resumedFrom: string }>(
        `/api/projects/${bundle.id}/generate`,
        {
          method: "POST",
          body: JSON.stringify({ resumeJobId: latestCreativeJob.id }),
        },
      );
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice(
        result.resumedFrom === "continuity_editor"
          ? "已从连续性审稿阶段继续；已保存的故事、剧本、人物与分镜都会保留。"
          : result.resumedFrom === "screenwriter"
            ? "已从剧本编写阶段继续；已完成分集会保留，只补写本阶段未完成的剧本，完成后等待你确认。"
            : "已从分镜阶段继续；已保存的故事、剧本和人物会保留，只补齐未完成的分镜。",
      );
      if (savedDraftIds.length)
        setScriptDrafts((current) => {
          const next = { ...current };
          savedDraftIds.forEach((id) => {
            if (current[id] === scriptDrafts[id]) delete next[id];
          });
          return next;
        });
      await loadProject(bundle.id);
      await refreshProjects();
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法继续创作任务");
      setBusy("");
    }
  }

  async function generateImage(kind: "character" | "shot", id: string) {
    if (!bundle || activeJobId) return;
    setBusy(`${kind}-${id}`);
    setError("");
    let submitted = false;
    try {
      const route =
        kind === "character"
          ? `/api/projects/${bundle.id}/characters/${id}/image`
          : `/api/projects/${bundle.id}/shots/${id}/image`;
      const result = await api<{ jobId: string }>(route, { method: "POST" });
      submitted = true;
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      await loadProject(bundle.id);
      setNotice(
        kind === "character"
          ? "角色图任务已提交，可在运行记录查看实际模型和工具。"
          : "分镜关键帧任务已提交，可在运行记录查看实际模型和工具。",
      );
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "图片生成失败");
    } finally {
      if (!submitted) setBusy("");
    }
  }

  async function renderVideos(
    provider: "comfyui" | "video-model",
    shotIds?: string[],
    options: { episodeId?: string; skipExisting?: boolean; assembleOnly?: boolean } = {},
  ) {
    if (!bundle || activeJobId) return;
    setBusy("render");
    setError("");
    try {
      const result = await api<{ jobId: string; shotCount: number }>(
        `/api/projects/${bundle.id}/render`,
        { method: "POST", body: JSON.stringify({ provider, shotIds, ...options }) },
      );
      setActiveJobId(result.jobId);
      setActiveJobProjectId(bundle.id);
      setNotice(
        options.assembleOnly
          ? "本集视频合成任务已提交。"
          : `已提交 ${result.shotCount} 个镜头的视频生成任务。`,
      );
      await loadProject(bundle.id);
    } catch (e) {
      handleMissingModel(e);
      setError(e instanceof Error ? e.message : "无法启动视频生成");
      setBusy("");
    }
  }
  const mediaRetry = bundle && latestJob ? getMediaRetry(latestJob, bundle) : null;
  async function retryFailedTask() {
    if (!mediaRetry || activeJobId) return;
    if (!window.confirm("重试只处理原任务范围。供应商可能已对失败或中断的请求计费，继续重试吗？"))
      return;
    if (mediaRetry.kind === "video") {
      await renderVideos(mediaRetry.provider, mediaRetry.shotIds, {
        episodeId: mediaRetry.episodeId,
        assembleOnly: mediaRetry.assembleOnly,
        skipExisting: true,
      });
    } else {
      await generateImage(mediaRetry.kind, mediaRetry.id);
    }
  }
  return { regenerate, resumeGeneration, generateImage, renderVideos, retryFailedTask, mediaRetry };
}
