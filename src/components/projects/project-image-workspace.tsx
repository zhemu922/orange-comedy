"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { CharacterImageWorkspace } from "@/components/projects/character-images";
import { StoryboardWorkspace } from "@/components/projects/storyboard-workspace";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { AssetRevisionRecord, CharacterRecord, ProjectBundle, ShotRecord } from "@/lib/types";
import type { LucideIcon } from "lucide-react";
import { Clapperboard, UserRound } from "lucide-react";
import type { RefObject } from "react";

export type ImageWorkspaceSection = "characters" | "storyboard";

export type ImageWorkspaceSectionItem = {
  id: ImageWorkspaceSection;
  title: string;
  description: string;
  meta: string;
  icon: LucideIcon;
};

export const imageWorkspaceSections = [
  {
    id: "characters",
    title: "人物三视图",
    description: "角色参考图与造型一致性",
    icon: UserRound,
  },
  {
    id: "storyboard",
    title: "分镜关键帧",
    description: "按集生成与修订镜头画面",
    icon: Clapperboard,
  },
] as const;

type ProjectImageWorkspaceProps = {
  bundle: ProjectBundle;
  section: ImageWorkspaceSection;
  sectionItems: ImageWorkspaceSectionItem[];
  focusEpisodeNumber: number | null;
  recoveryError: string;
  recoveryEpisodeNumber: number;
  recoveryRequestId: number;
  canContinue: boolean;
  busy: string;
  taskActive: boolean;
  imageConnected: boolean;
  detailRef: RefObject<HTMLDivElement | null>;
  onSectionChange: (section: ImageWorkspaceSection) => void;
  onContinue: () => void;
  onGenerateImage: (kind: "character" | "shot", id: string) => void;
  onSaveCharacter: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>;
  onSaveShot: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>;
  onReviseShot: (
    id: string,
    instruction: string,
    currentShot: Partial<ShotRecord>,
  ) => Promise<{ shot: Partial<ShotRecord>; notes: string }>;
  onLoadRevisions: (
    assetType: "character" | "shot",
    assetId: string,
  ) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (revisionId: string) => Promise<void>;
  onConfigure: () => void;
  onStartAIEdit: (request: AIEditRequest) => void;
};

export function ProjectImageWorkspace({
  bundle,
  section,
  sectionItems,
  focusEpisodeNumber,
  recoveryError,
  recoveryEpisodeNumber,
  recoveryRequestId,
  canContinue,
  busy,
  taskActive,
  imageConnected,
  detailRef,
  onSectionChange,
  onContinue,
  onGenerateImage,
  onSaveCharacter,
  onSaveShot,
  onReviseShot,
  onLoadRevisions,
  onRestoreRevision,
  onConfigure,
  onStartAIEdit,
}: ProjectImageWorkspaceProps) {
  return (
    <div className="image-workspace" ref={detailRef}>
      <Tabs
        value={section}
        onValueChange={(value) => onSectionChange(value as ImageWorkspaceSection)}
        className="image-workspace-tabs"
      >
        <div className="image-workspace-chrome">
          <TabsList className="image-workspace-nav" aria-label="图片创作内容">
            {sectionItems.map((item) => {
              const Icon = item.icon;
              return (
                <TabsTrigger
                  value={item.id}
                  id={"image-section-tab-" + item.id}
                  key={item.id}
                  className={section === item.id ? "is-active" : ""}
                  title={item.meta}
                >
                  <Icon size={15} aria-hidden="true" />
                  {item.title}
                  <small>{item.meta}</small>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        <div className="image-workspace-stage">
          <TabsContent
            forceMount
            value="characters"
            className="image-workspace-pane"
            id="image-section-panel-characters"
          >
            <CharacterImageWorkspace
              characters={bundle.characters}
              onGenerate={onGenerateImage}
              onSave={onSaveCharacter}
              onLoadRevisions={(id) => onLoadRevisions("character", id)}
              onRestoreRevision={onRestoreRevision}
              busy={busy}
              taskActive={taskActive}
              imageConnected={imageConnected}
              onConfigure={onConfigure}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
          <TabsContent
            forceMount
            value="storyboard"
            className="image-workspace-pane"
            id="image-section-panel-storyboard"
          >
            <StoryboardWorkspace
              bundle={bundle}
              focusEpisodeNumber={focusEpisodeNumber}
              recoveryError={recoveryError}
              recoveryEpisodeNumber={recoveryEpisodeNumber}
              recoveryRequestId={recoveryRequestId}
              canContinue={canContinue}
              onContinue={onContinue}
              onGenerateImage={onGenerateImage}
              onSave={onSaveShot}
              onRevise={onReviseShot}
              onLoadRevisions={(id) => onLoadRevisions("shot", id)}
              onRestoreRevision={onRestoreRevision}
              busy={busy}
              taskActive={taskActive}
              imageConnected={imageConnected}
              onConfigure={onConfigure}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
