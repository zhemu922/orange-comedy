"use client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { CreativeChatPanel } from "@/components/chat/creative-chat-panel";
import {
  ProjectImageWorkspace,
  imageWorkspaceSections,
  type ImageWorkspaceSection,
  type ImageWorkspaceSectionItem,
} from "@/components/projects/project-image-workspace";
import {
  ProjectTextWorkspace,
  textWorkspaceSections,
  type TextWorkspaceSection,
  type TextWorkspaceSectionItem,
} from "@/components/projects/project-text-workspace";
import { ProjectWorkspaceHeader } from "@/components/projects/project-workspace-header";
import { PreviewWorkspace } from "@/components/projects/video-preview-workspace";
import { WorkflowWorkspace } from "@/components/projects/workflow-trace";
import { ChevronRight, Film, ImagePlus, MessageCircle, ScrollText, Workflow } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useWorkspaceActions } from "@/components/workspace/use-workspace-actions";
import { useWorkspace } from "@/components/workspace/workspace-provider";

import { WorkspaceLoading } from "@/components/workspace/workspace-loading";
import { useProjectAssets } from "./hooks/use-project-assets";
import { useProjectAssistant } from "./hooks/use-project-assistant";
import { useProjectData, type ProjectData } from "./hooks/use-project-data";
import { useProjectGeneration } from "./hooks/use-project-generation";
type ProjectContentTab = "text" | "image" | "video";
export function ProjectWorkspace({
  projectId,
  sessionId,
  initialAssistantOpen = false,
}: {
  projectId: string;
  sessionId?: string;
  initialAssistantOpen?: boolean;
}) {
  const data = useProjectData(projectId, sessionId);
  if (data.loading || !data.bundle) return <WorkspaceLoading />;
  return <ProjectWorkspaceContent data={data} initialAssistantOpen={initialAssistantOpen} />;
}

function ProjectWorkspaceContent({
  data,
  initialAssistantOpen,
}: {
  data: ProjectData;
  initialAssistantOpen: boolean;
}) {
  const assets = useProjectAssets(data);
  const generation = useProjectGeneration(data);
  const assistant = useProjectAssistant(data, assets, initialAssistantOpen);
  const { providers, skills, refreshSkills, setError } = useWorkspace();
  const { openSettings, moveProjectToTrash } = useWorkspaceActions();

  useEffect(() => {
    if (skills.length > 0) return;
    const controller = new AbortController();
    void refreshSkills(controller.signal).catch((error) => {
      if (!controller.signal.aborted) {
        setError(error instanceof Error ? error.message : "Skill 列表加载失败");
      }
    });
    return () => controller.abort();
  }, [skills.length, refreshSkills, setError]);

  const {
    bundle,
    busy,
    activeJobId,
    latestJob,
    latestCreativeJob,
    checkpoint,
    latestFailedResumeStage,
    activeEpisodeId,
    setActiveEpisodeId,
    scriptDrafts,
    setScriptDrafts,
  } = data;
  const {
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
  } = assets;
  const { regenerate, resumeGeneration, generateImage, renderVideos, retryFailedTask, mediaRetry } =
    generation;
  const {
    projectChat,
    projectChatOpen,
    setProjectChatOpen,
    projectChatTarget,
    setProjectChatTarget,
    projectChatInput,
    setProjectChatInput,
    projectChatBusy,
    projectLiveReply,
    projectProcessSteps,
    setProjectProcessSteps,
    projectChatPendingLabel,
    aiEditTarget,
    setAIEditTarget,
    aiEditField,
    aiEditCandidate,
    setAIEditCandidate,
    revisionModelId,
    setRevisionModelId,
    openAIEdit,
    selectAIEditField,
    applyAIEditCandidate,
    sendProjectChat,
    openProjectAssistant,
  } = assistant;
  const [projectContentTab, setProjectContentTab] = useState<ProjectContentTab>("text");
  const [storyboardRecoveryError, setStoryboardRecoveryError] = useState("");
  const [storyboardRecoveryEpisodeNumber, setStoryboardRecoveryEpisodeNumber] = useState(1);
  const [storyboardRecoveryRequestId, setStoryboardRecoveryRequestId] = useState(0);
  const [storyboardFocusEpisodeNumber, setStoryboardFocusEpisodeNumber] = useState<number | null>(
    null,
  );
  const [textWorkspaceSection, setTextWorkspaceSection] = useState<TextWorkspaceSection>("story");
  const [imageWorkspaceSection, setImageWorkspaceSection] =
    useState<ImageWorkspaceSection>("characters");
  const [traceSectionOpen, setTraceSectionOpen] = useState(false);
  const projectContentScrollRef = useRef<HTMLDivElement>(null);
  const scriptSectionRef = useRef<HTMLDivElement>(null);
  const textWorkspaceDetailRef = useRef<HTMLDivElement>(null);
  const imageWorkspaceDetailRef = useRef<HTMLDivElement>(null);
  const traceSectionRef = useRef<HTMLDivElement>(null);
  const activeEpisode = useMemo(
    () =>
      bundle?.episodes.find((item) => item.id === activeEpisodeId) ?? bundle?.episodes[0] ?? null,
    [bundle, activeEpisodeId],
  );
  const scriptCount = bundle?.episodes.filter((episode) => episode.script.trim()).length ?? 0;
  const textSectionItems: TextWorkspaceSectionItem[] = bundle
    ? textWorkspaceSections.map((section) => ({
        ...section,
        meta:
          section.id === "story"
            ? "整季设定"
            : section.id === "outlines"
              ? `${bundle.episodes.length} 集`
              : section.id === "characters"
                ? `${bundle.characters.length} 位`
                : section.id === "hooks"
                  ? "故事节奏"
                  : `${scriptCount} / ${bundle.episodes.length} 集`,
      }))
    : [];
  const imageSectionItems: ImageWorkspaceSectionItem[] = bundle
    ? imageWorkspaceSections.map((section) => ({
        ...section,
        meta:
          section.id === "characters"
            ? `${bundle.characters.filter((character) => character.imagePath).length} / ${bundle.characters.length}`
            : `${bundle.shots.filter((shot) => shot.imagePath).length} / ${bundle.shots.length}`,
      }))
    : [];
  function getActiveProjectScroller() {
    const host = projectContentScrollRef.current;
    if (!host) return null;
    const textActive = host.querySelector("#project-module-panel-text:not([hidden])");
    if (textActive) {
      const outlinesBody = host.querySelector<HTMLElement>(
        "#text-section-panel-outlines:not([hidden]) .episode-outlines-body",
      );
      if (outlinesBody) return outlinesBody;
      const characterBody = host.querySelector<HTMLElement>(
        "#text-section-panel-characters:not([hidden]) .character-card-scroll",
      );
      if (characterBody) return characterBody;
      const hooksBody = host.querySelector<HTMLElement>(
        "#text-section-panel-hooks:not([hidden]) .hooks-detail-scroll",
      );
      if (hooksBody) return hooksBody;
      const scriptBody = host.querySelector<HTMLElement>(
        "#text-section-panel-script:not([hidden]) .script-textarea",
      );
      if (scriptBody) return scriptBody;
      const textStage = host.querySelector<HTMLElement>(".text-workspace-stage");
      if (textStage) return textStage;
    }
    const imageActive = host.querySelector("#project-module-panel-image:not([hidden])");
    if (imageActive) {
      const characterBody = host.querySelector<HTMLElement>(
        "#image-section-panel-characters:not([hidden]) .image-detail-scroll",
      );
      if (characterBody) return characterBody;
      const storyboardBody = host.querySelector<HTMLElement>(
        "#image-section-panel-storyboard:not([hidden]) .image-detail-scroll",
      );
      if (storyboardBody) return storyboardBody;
      const imageStage = host.querySelector<HTMLElement>(".image-workspace-stage");
      if (imageStage) return imageStage;
    }
    return host.querySelector<HTMLElement>(".project-content-panel:not([hidden])");
  }

  function scrollActiveProjectContent(options?: ScrollToOptions) {
    getActiveProjectScroller()?.scrollTo({ top: 0, left: 0, ...options });
  }

  function openScriptForEpisode(episodeId: string) {
    setActiveEpisodeId(episodeId);
    setProjectContentTab("text");
    setTextWorkspaceSection("script");
    const episode = bundle?.episodes.find((item) => item.id === episodeId);
    setProjectChatTarget(episode ? `分集剧本 · 第 ${episode.number} 集` : "分集剧本");
    window.requestAnimationFrame(() => {
      scriptSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function openTextSection(section: TextWorkspaceSection) {
    setProjectContentTab("text");
    setTextWorkspaceSection(section);
    setProjectChatTarget(
      section === "story"
        ? "文本创作 · 故事大纲"
        : section === "outlines"
          ? "文本创作 · 分集大纲"
          : section === "characters"
            ? "文本创作 · 人物档案"
            : section === "hooks"
              ? "文本创作 · 钩子与伏笔"
              : "文本创作 · 分集剧本",
    );
    window.requestAnimationFrame(() => scrollActiveProjectContent({ behavior: "smooth" }));
  }

  function selectProjectContentTab(value: string) {
    const tab = value as ProjectContentTab;
    setProjectContentTab(tab);
    setProjectChatTarget(tab === "text" ? "文本创作" : tab === "image" ? "图片生成" : "视频生成");
  }

  function openImageSection(section: ImageWorkspaceSection) {
    setProjectContentTab("image");
    setImageWorkspaceSection(section);
    setProjectChatTarget(
      section === "characters" ? "图片生成 · 人物三视图" : "图片生成 · 分镜关键帧",
    );
    window.requestAnimationFrame(() => scrollActiveProjectContent({ behavior: "smooth" }));
  }

  function openExecutionDetails() {
    setProjectChatTarget("AI 执行记录");
    window.requestAnimationFrame(() => {
      if (traceSectionRef.current) {
        setTraceSectionOpen(true);
        traceSectionRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }
  function openStoryboardAdjustment(episodeNumber: number) {
    const error = latestJob?.error ?? "";
    setStoryboardRecoveryError(error);
    setProjectContentTab("image");
    setImageWorkspaceSection("storyboard");
    setStoryboardFocusEpisodeNumber(episodeNumber);
    setProjectChatTarget("图片生成 · 分镜关键帧");
    setStoryboardRecoveryEpisodeNumber(episodeNumber);
    setStoryboardRecoveryRequestId((current) => current + 1);
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        document
          .getElementById(`storyboard-episode-${episodeNumber}`)
          ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }),
    );
  }
  useEffect(() => {
    scrollActiveProjectContent();
  }, [projectContentTab]);
  if (!bundle) return <WorkspaceLoading />;
  return (
    <section className="project-workspace-shell" key={bundle.id}>
      <ProjectWorkspaceHeader
        bundle={bundle}
        latestJob={latestJob}
        activeJobId={activeJobId ?? ""}
        busy={busy}
        canResume={Boolean(latestFailedResumeStage)}
        creativeJob={latestCreativeJob}
        canRetryMedia={Boolean(mediaRetry)}
        onRetryMedia={() => void retryFailedTask()}
        onReview={() => openTextSection(checkpoint?.section ?? "story")}
        onStartDiscussion={openProjectAssistant}
        onExport={() => void exportProject(openScriptForEpisode)}
        onRegenerate={() => void regenerate()}
        onResume={() => void resumeGeneration()}
        onAdjustStoryboard={openStoryboardAdjustment}
        onMoveToTrash={() => void moveProjectToTrash(bundle.id)}
        onShowExecution={openExecutionDetails}
      />
      <div className="project-dual-workspace">
        <section className="project-content-module" aria-label="项目创作内容">
          <Tabs
            value={projectContentTab}
            onValueChange={selectProjectContentTab}
            className="project-tabs-root"
          >
            <div className="project-module-toolbar">
              <TabsList className="project-content-tabs" aria-label="创作模块">
                <TabsTrigger value="text" id="project-module-tab-text">
                  <ScrollText size={14} aria-hidden="true" />
                  文本
                </TabsTrigger>
                <TabsTrigger value="image" id="project-module-tab-image">
                  <ImagePlus size={14} aria-hidden="true" />
                  图片
                </TabsTrigger>
                <TabsTrigger value="video" id="project-module-tab-video">
                  <Film size={14} aria-hidden="true" />
                  视频
                </TabsTrigger>
              </TabsList>
              <Button
                size="default"
                variant="outline"
                type="button"
                className="project-ai-toggle"
                onClick={openProjectAssistant}
                aria-haspopup="dialog"
                aria-label="打开项目对话"
              >
                <MessageCircle size={15} />
                <span>项目对话</span>
                {projectChat.length > 0 && <small>{projectChat.length}</small>}
              </Button>
            </div>
            <div className="project-content-scroll" ref={projectContentScrollRef}>
              <TabsContent
                forceMount
                value="text"
                className="project-content-panel project-content-section"
                id="project-module-panel-text"
              >
                <ProjectTextWorkspace
                  bundle={bundle}
                  section={textWorkspaceSection}
                  sectionItems={textSectionItems}
                  activeEpisode={activeEpisode}
                  activeEpisodeId={activeEpisode?.id ?? ""}
                  scriptDraft={
                    activeEpisode ? (scriptDrafts[activeEpisode.id] ?? activeEpisode.script) : ""
                  }
                  busy={busy}
                  detailRef={textWorkspaceDetailRef}
                  scriptRef={scriptSectionRef}
                  onSectionChange={openTextSection}
                  onSelectEpisode={openScriptForEpisode}
                  scriptDrafts={scriptDrafts}
                  onSetActiveEpisode={setActiveEpisodeId}
                  onDraftChange={(value) => {
                    if (activeEpisode)
                      setScriptDrafts((current) => ({
                        ...current,
                        [activeEpisode.id]: value,
                      }));
                  }}
                  onSaveStoryBible={saveStoryBible}
                  onSaveCharacter={saveCharacter}
                  onReviseCharacter={reviseCharacter}
                  onSaveScript={saveScript}
                  onReviseScript={reviseScript}
                  onLoadRevisions={loadRevisions}
                  onRestoreRevision={restoreRevision}
                  onStartAIEdit={openAIEdit}
                />
              </TabsContent>
              <TabsContent
                forceMount
                value="image"
                className="project-content-panel project-content-section"
                id="project-module-panel-image"
              >
                <ProjectImageWorkspace
                  bundle={bundle}
                  section={imageWorkspaceSection}
                  sectionItems={imageSectionItems}
                  focusEpisodeNumber={storyboardFocusEpisodeNumber}
                  recoveryError={storyboardRecoveryError}
                  recoveryEpisodeNumber={storyboardRecoveryEpisodeNumber}
                  recoveryRequestId={storyboardRecoveryRequestId}
                  canContinue={Boolean(latestFailedResumeStage) && !activeJobId && !busy}
                  busy={busy}
                  taskActive={Boolean(activeJobId)}
                  imageConnected={providers.image}
                  detailRef={imageWorkspaceDetailRef}
                  onSectionChange={openImageSection}
                  onContinue={() => void resumeGeneration()}
                  onGenerateImage={generateImage}
                  onSaveCharacter={saveCharacter}
                  onSaveShot={saveShot}
                  onReviseShot={reviseShot}
                  onLoadRevisions={loadRevisions}
                  onRestoreRevision={restoreRevision}
                  onConfigure={() => openSettings("image")}
                  onStartAIEdit={openAIEdit}
                />
              </TabsContent>
              <TabsContent
                forceMount
                value="video"
                className="project-content-panel project-content-section"
                id="project-module-panel-video"
              >
                <PreviewWorkspace
                  bundle={bundle}
                  onRender={renderVideos}
                  onCopyPrompt={copyPrompt}
                  onSaveShot={saveShot}
                  busy={busy}
                  taskActive={Boolean(activeJobId)}
                  videoConnected={providers.video}
                  videoEngines={providers.videoEngines}
                  ffmpegConnected={providers.ffmpeg}
                  onConfigure={() => openSettings("video")}
                  onStartAIEdit={openAIEdit}
                />
              </TabsContent>
              <Collapsible
                className="project-content-section project-activity-section"
                open={traceSectionOpen}
                onOpenChange={setTraceSectionOpen}
                ref={traceSectionRef}
              >
                <CollapsibleTrigger onClick={() => setProjectChatTarget("AI 执行记录")}>
                  <span>
                    <Workflow size={15} />
                    AI 执行记录
                  </span>
                  <small>{bundle.jobs.length} 条任务记录 · Skills 与工具调用</small>
                  <ChevronRight size={14} />
                </CollapsibleTrigger>
                <WorkflowWorkspace bundle={bundle} skills={skills} />
              </Collapsible>
            </div>
          </Tabs>
        </section>
        {projectChatOpen && (
          <Dialog open={projectChatOpen} onOpenChange={setProjectChatOpen}>
            <DialogContent
              overlayClassName="project-ai-overlay"
              className="project-ai-drawer"
              aria-labelledby="project-ai-title"
              showClose={false}
            >
              <CreativeChatPanel
                bundle={bundle}
                chat={
                  aiEditTarget
                    ? projectChat.filter(
                        (message) =>
                          message.target ===
                          `${aiEditTarget.kind}:${aiEditTarget.assetId}:${aiEditField}`,
                      )
                    : projectChat
                }
                processSteps={projectProcessSteps}
                liveReply={projectLiveReply}
                pendingLabel={projectChatPendingLabel}
                chatInput={projectChatInput}
                onChatInputChange={setProjectChatInput}
                onSendChat={sendProjectChat}
                chatBusy={projectChatBusy}
                target={projectChatTarget}
                onClose={() => setProjectChatOpen(false)}
                aiEditTarget={aiEditTarget}
                aiEditField={aiEditField}
                onAIEditFieldChange={selectAIEditField}
                aiEditCandidate={aiEditCandidate}
                onAIEditCandidateChange={(value) =>
                  setAIEditCandidate((current) => (current ? { ...current, value } : current))
                }
                onApplyAIEdit={() => void applyAIEditCandidate()}
                onSelectEditTarget={openAIEdit}
                onExitAIEdit={() => {
                  setAIEditTarget(null);
                  setAIEditCandidate(null);
                  setProjectProcessSteps([]);
                }}
                revisionModelId={revisionModelId}
                onRevisionModelChange={(id) => setRevisionModelId(id)}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
    </section>
  );
}
