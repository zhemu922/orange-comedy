"use client";

import { api } from "@/components/client-api";
import type {
  AssetRevisionRecord,
  AssetRevisionType,
  CharacterRecord,
  EpisodeRecord,
  ShotRecord,
  StoryBible,
} from "@/lib/types";

import type { ProjectData } from "@/components/projects/hooks/use-project-data";
import { useWorkspace } from "@/components/workspace/workspace-provider";

export function useProjectAssets(data: ProjectData) {
  const { bundle, loadProject, setBusy, scriptDrafts, setScriptDrafts } = data;
  const { setError, setNotice } = useWorkspace();
  async function saveStoryBible(storyBible: StoryBible): Promise<boolean> {
    if (!bundle) return false;
    setBusy("story-bible");
    setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}`, {
        method: "PATCH",
        body: JSON.stringify({ storyBible }),
      });
      await loadProject(bundle.id);
      setNotice(result.message || "故事圣经已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "故事圣经保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function saveScript(
    episode: EpisodeRecord,
    script: string,
    metadata?: Partial<
      Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">
    >,
  ): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-${episode.id}`);
    setError("");
    try {
      await api(`/api/episodes/${episode.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...metadata, script }),
      });
      await loadProject(bundle.id);
      setScriptDrafts((current) => {
        if (current[episode.id] !== script) return current;
        const next = { ...current };
        delete next[episode.id];
        return next;
      });
      setNotice("剧本已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseScript(
    episode: EpisodeRecord,
    instruction: string,
    currentScript: string,
  ): Promise<{ script: string; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    const result = await api<{ script: string; notes: string }>(`/api/episodes/${episode.id}`, {
      method: "POST",
      body: JSON.stringify({ action: "revise", instruction, currentScript }),
    });
    return result;
  }

  async function saveCharacter(
    characterId: string,
    patch: Partial<CharacterRecord>,
  ): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-character-${characterId}`);
    setError("");
    try {
      const result = await api<{ message?: string }>(
        `/api/projects/${bundle.id}/characters/${characterId}`,
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      await loadProject(bundle.id);
      setNotice(result.message || "人物设定已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "人物保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseCharacter(
    characterId: string,
    instruction: string,
    currentCharacter: Partial<CharacterRecord>,
  ): Promise<{ character: Partial<CharacterRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ character: Partial<CharacterRecord>; notes: string }>(
      `/api/projects/${bundle.id}/characters/${characterId}`,
      { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentCharacter }) },
    );
  }

  async function saveShot(shotId: string, patch: Partial<ShotRecord>): Promise<boolean> {
    if (!bundle) return false;
    setBusy(`save-shot-${shotId}`);
    setError("");
    try {
      const result = await api<{ message?: string }>(`/api/projects/${bundle.id}/shots/${shotId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      await loadProject(bundle.id);
      setNotice(result.message || "分镜已保存。");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "分镜保存失败");
      return false;
    } finally {
      setBusy("");
    }
  }

  async function reviseShot(
    shotId: string,
    instruction: string,
    currentShot: Partial<ShotRecord>,
  ): Promise<{ shot: Partial<ShotRecord>; notes: string }> {
    if (!bundle) throw new Error("项目未打开");
    return api<{ shot: Partial<ShotRecord>; notes: string }>(
      `/api/projects/${bundle.id}/shots/${shotId}`,
      { method: "POST", body: JSON.stringify({ action: "revise", instruction, currentShot }) },
    );
  }

  async function loadRevisions(
    assetType: AssetRevisionType,
    assetId: string,
  ): Promise<AssetRevisionRecord[]> {
    if (!bundle) return [];
    const result = await api<{ revisions: AssetRevisionRecord[] }>(
      `/api/projects/${bundle.id}/revisions?type=${assetType}&assetId=${encodeURIComponent(assetId)}`,
    );
    return result.revisions;
  }

  async function restoreRevision(revisionId: string) {
    if (!bundle) return;
    const result = await api<{ assetType: AssetRevisionType; assetId: string; message: string }>(
      `/api/projects/${bundle.id}/revisions`,
      { method: "POST", body: JSON.stringify({ revisionId }) },
    );
    await loadProject(bundle.id);
    if (result.assetType === "episode") {
      const restoredEpisode = bundle.episodes.find((episode) => episode.id === result.assetId);
      if (restoredEpisode)
        setScriptDrafts((current) => {
          const next = { ...current };
          delete next[result.assetId];
          return next;
        });
    }
    setNotice(result.message);
  }

  async function exportProject(onUnsavedEpisode: (id: string) => void) {
    if (!bundle) return;
    const unsavedEpisode = bundle.episodes.find(
      (episode) =>
        scriptDrafts[episode.id] !== undefined && scriptDrafts[episode.id] !== episode.script,
    );
    if (unsavedEpisode) {
      onUnsavedEpisode(unsavedEpisode.id);
      setNotice(
        `EP ${String(unsavedEpisode.number).padStart(2, "0")} 有未保存修改。先保存剧本，再导出项目创作包。`,
      );
      return;
    }
    setBusy("export");
    try {
      const response = await fetch(`/api/projects/${bundle.id}/export`);
      if (!response.ok) throw new Error("导出失败");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${bundle.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").trim() || "OrangeComedy"}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("项目创作包已导出为 JSON。");
    } catch (e) {
      setError(e instanceof Error ? e.message : "导出失败");
    } finally {
      setBusy("");
    }
  }

  async function copyPrompt(prompt: string) {
    try {
      await navigator.clipboard.writeText(prompt);
      setError("");
      setNotice("视频提示词已复制到剪贴板。");
    } catch {
      setError("无法访问剪贴板，请检查浏览器权限后重试。");
    }
  }
  return {
    saveStoryBible,
    saveScript,
    reviseScript,
    saveCharacter,
    reviseCharacter,
    saveShot,
    reviseShot,
    loadRevisions,
    restoreRevision,
    exportProject,
    copyPrompt,
  };
}
export type ProjectAssets = ReturnType<typeof useProjectAssets>;
