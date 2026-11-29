"use client";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { CreativeChatPanel } from "@/components/chat/project-chat-panel";
import { CharacterImageWorkspace } from "@/components/projects/components/character-images";
import {
  ProjectTextWorkspace,
  textWorkspaceSections,
  type TextWorkspaceSection,
  type TextWorkspaceSectionItem,
} from "@/components/projects/components/project-text-workspace";
import { ProjectWorkspaceHeader } from "@/components/projects/components/project-workspace-header";
import { StoryboardWorkspace } from "@/components/projects/components/storyboard-workspace";
import { PreviewWorkspace } from "@/components/projects/components/video-preview-workspace";
import { WorkflowWorkspace } from "@/components/projects/components/workflow-trace";
import {
  ChevronRight,
  Clapperboard,
  Film,
  ImagePlus,
  MessageCircle,
  ScrollText,
  UserRound,
  Workflow,
} from "lucide-react";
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
}: {
  projectId: string;
  sessionId?: string;
}) {
  const data = useProjectData(projectId, sessionId);
  if (data.loading || !data.bundle) return <WorkspaceLoading />;
  return <ProjectWorkspaceContent data={data} sessionId={sessionId} />;
}

function ProjectWorkspaceContent({ data, sessionId }: { data: ProjectData; sessionId?: string }) {
  const assets = useProjectAssets(data);
  const generation = useProjectGeneration(data);
  const assistant = useProjectAssistant(data, assets, sessionId);
  const { providers, skills } = useWorkspace();
  const { openSettings, moveProjectToTrash } = useWorkspaceActions();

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
    openAIEdit,
    selectAIEditField,
    applyAIEditCandidate,
    sendProjectChat,
    startProjectSession,
    openProjectAssistant,
  } = assistant;
  const [projectContentTab, setProjectContentTab] = useState<ProjectContentTab>("text");
  const [textWorkspaceSection, setTextWorkspaceSection] = useState<TextWorkspaceSection>("story");
  const [traceSectionOpen, setTraceSectionOpen] = useState(false);
  const projectContentScrollRef = useRef<HTMLDivElement>(null);
  const scriptSectionRef = useRef<HTMLDivElement>(null);
  const textWorkspaceDetailRef = useRef<HTMLDivElement>(null);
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
            ? `${bundle.episodes.length} 集`
            : section.id === "characters"
              ? `${bundle.characters.length} 位`
              : section.id === "hooks"
                ? "故事节奏"
                : `${scriptCount} / ${bundle.episodes.length} 集`,
      }))
    : [];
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
        : section === "characters"
          ? "文本创作 · 人物档案"
          : section === "hooks"
            ? "文本创作 · 钩子与伏笔"
            : "文本创作 · 分集剧本",
    );
    window.requestAnimationFrame(() =>
      projectContentScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" }),
    );
  }

  function selectProjectContentTab(value: string) {
    const tab = value as ProjectContentTab;
    setProjectContentTab(tab);
    setProjectChatTarget(tab === "text" ? "文本创作" : tab === "image" ? "图片生成" : "视频生成");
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
  useEffect(() => {
    projectContentScrollRef.current?.scrollTo({ top: 0, left: 0 });
  }, [projectContentTab]);
  if (!bundle) return <WorkspaceLoading />;
  return (
    <section className="project-workspace-shell" key={bundle.id}>
      <ProjectWorkspaceHeader
        bundle={bundle}
        latestJob={latestJob}
        activeJob={bundle.jobs.find((job) => job.id === activeJobId) || latestJob}
        activeJobId={activeJobId ?? ""}
        busy={busy}
        canResume={Boolean(latestFailedResumeStage)}
        creativeJob={latestCreativeJob}
        canRetryMedia={Boolean(mediaRetry)}
        onRetryMedia={() => void retryFailedTask()}
        onReview={() => openTextSection(checkpoint?.section ?? "story")}
        onStartDiscussion={() => void startProjectSession(bundle.id)}
        onExport={() => void exportProject(openScriptForEpisode)}
        onRegenerate={() => void regenerate()}
        onResume={() => void resumeGeneration()}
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
                  <span>
                    <ScrollText size={15} />
                    文本创作
                  </span>
                  <small>
                    文本模型 {providers.text ? "已连接" : "未配置"}
                    <i>故事 · 人物 · 剧本</i>
                  </small>
                </TabsTrigger>
                <TabsTrigger value="image" id="project-module-tab-image">
                  <span>
                    <ImagePlus size={15} />
                    图片生成
                  </span>
                  <small>
                    图片模型 {providers.image ? "已连接" : "未配置"}
                    <i>三视图 · 关键帧</i>
                  </small>
                </TabsTrigger>
                <TabsTrigger value="video" id="project-module-tab-video">
                  <span>
                    <Film size={15} />
                    视频生成
                  </span>
                  <small>
                    {providers.video ? "视频服务已连接" : "视频服务未配置"}
                    <i>
                      {bundle.shots.filter((shot) => shot.videoPath).length} / {bundle.shots.length}{" "}
                      段已生成
                      {providers.videoEngines.model || providers.videoEngines.comfyui
                        ? ` · ${[providers.videoEngines.model ? "视频模型" : "", providers.videoEngines.comfyui ? "ComfyUI" : ""].filter(Boolean).join(" / ")}`
                        : ""}
                    </i>
                  </small>
                </TabsTrigger>
              </TabsList>
              <Button
                size="default"
                variant="outline"
                type="button"
                className="project-ai-toggle"
                onClick={openProjectAssistant}
                aria-haspopup="dialog"
                aria-label="打开 AI 创作助手"
              >
                <MessageCircle size={15} />
                <span>AI 助手</span>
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
                <Collapsible className="project-content-subsection">
                  <CollapsibleTrigger onClick={() => setProjectChatTarget("图片生成 · 人物三视图")}>
                    <span>
                      <UserRound size={14} />
                      人物三视图
                    </span>
                    <small>
                      {bundle.characters.filter((character) => character.imagePath).length} /{" "}
                      {bundle.characters.length} 位已生成
                    </small>
                    <ChevronRight size={13} />
                  </CollapsibleTrigger>
                  <CharacterImageWorkspace
                    characters={bundle.characters}
                    onGenerate={generateImage}
                    onSave={saveCharacter}
                    onLoadRevisions={(id) => loadRevisions("character", id)}
                    onRestoreRevision={restoreRevision}
                    busy={busy}
                    taskActive={Boolean(activeJobId)}
                    imageConnected={providers.image}
                    onConfigure={() => openSettings("image")}
                    onStartAIEdit={openAIEdit}
                  />
                </Collapsible>
                <Collapsible className="project-content-subsection">
                  <CollapsibleTrigger onClick={() => setProjectChatTarget("图片生成 · 分镜关键帧")}>
                    <span>
                      <Clapperboard size={14} />
                      分镜关键帧
                    </span>
                    <small>
                      {bundle.shots.filter((shot) => shot.imagePath).length} / {bundle.shots.length}{" "}
                      张已生成
                    </small>
                    <ChevronRight size={13} />
                  </CollapsibleTrigger>
                  <StoryboardWorkspace
                    bundle={bundle}
                    onGenerateImage={generateImage}
                    onSave={saveShot}
                    onRevise={reviseShot}
                    onLoadRevisions={(id) => loadRevisions("shot", id)}
                    onRestoreRevision={restoreRevision}
                    busy={busy}
                    taskActive={Boolean(activeJobId)}
                    imageConnected={providers.image}
                    onConfigure={() => openSettings("image")}
                    onStartAIEdit={openAIEdit}
                  />
                </Collapsible>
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
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
    </section>
  );
}
