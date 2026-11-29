"use client";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { CharactersWorkspace } from "@/components/projects/components/characters-workspace";
import { ScriptWorkspace } from "@/components/projects/components/episode-script";
import { HooksWorkspace } from "@/components/projects/components/story-hooks";
import { TextOverview } from "@/components/projects/components/story-overview";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  AssetRevisionRecord,
  AssetRevisionType,
  CharacterRecord,
  EpisodeRecord,
  ProjectBundle,
  StoryBible,
} from "@/lib/types";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Palette, ScrollText, Sparkles } from "lucide-react";
import type { RefObject } from "react";

export type TextWorkspaceSection = "story" | "characters" | "hooks" | "script";

export type TextWorkspaceSectionItem = {
  id: TextWorkspaceSection;
  title: string;
  description: string;
  meta: string;
  icon: LucideIcon;
};

export const textWorkspaceSections = [
  {
    id: "story",
    title: "故事大纲",
    description: "梗概、整季走线与分集大纲",
    icon: BookOpen,
  },
  {
    id: "characters",
    title: "人物档案",
    description: "主角配角、动机与关系",
    icon: Palette,
  },
  {
    id: "hooks",
    title: "钩子与伏笔",
    description: "开场抓点、线索回收、集尾悬念",
    icon: Sparkles,
  },
  {
    id: "script",
    title: "分集剧本",
    description: "按集编写、保存与修订",
    icon: ScrollText,
  },
] as const;

type ProjectTextWorkspaceProps = {
  bundle: ProjectBundle;
  section: TextWorkspaceSection;
  sectionItems: TextWorkspaceSectionItem[];
  activeEpisode: EpisodeRecord | null;
  activeEpisodeId: string;
  scriptDraft: string;
  scriptDrafts: Record<string, string>;
  busy: string;
  detailRef: RefObject<HTMLDivElement | null>;
  scriptRef: RefObject<HTMLDivElement | null>;
  onSectionChange: (section: TextWorkspaceSection) => void;
  onSelectEpisode: (episodeId: string) => void;
  onSetActiveEpisode: (episodeId: string) => void;
  onDraftChange: (value: string) => void;
  onSaveStoryBible: (storyBible: StoryBible) => Promise<boolean>;
  onSaveCharacter: (id: string, patch: Partial<CharacterRecord>) => Promise<boolean>;
  onReviseCharacter: (
    id: string,
    instruction: string,
    currentCharacter: Partial<CharacterRecord>,
  ) => Promise<{ character: Partial<CharacterRecord>; notes: string }>;
  onSaveScript: (
    episode: EpisodeRecord,
    text: string,
    metadata?: Partial<
      Pick<EpisodeRecord, "title" | "hook" | "outline" | "foreshadowing" | "cliffhanger">
    >,
  ) => Promise<boolean>;
  onReviseScript: (
    episode: EpisodeRecord,
    instruction: string,
    currentScript: string,
  ) => Promise<{ script: string; notes: string }>;
  onLoadRevisions: (
    assetType: AssetRevisionType,
    assetId: string,
  ) => Promise<AssetRevisionRecord[]>;
  onRestoreRevision: (revisionId: string) => Promise<void>;
  onStartAIEdit: (request: AIEditRequest) => void;
};

export function ProjectTextWorkspace({
  bundle,
  section,
  sectionItems,
  activeEpisode,
  activeEpisodeId,
  scriptDraft,
  scriptDrafts,
  busy,
  detailRef,
  scriptRef,
  onSectionChange,
  onSelectEpisode,
  onSetActiveEpisode,
  onDraftChange,
  onSaveStoryBible,
  onSaveCharacter,
  onReviseCharacter,
  onSaveScript,
  onReviseScript,
  onLoadRevisions,
  onRestoreRevision,
  onStartAIEdit,
}: ProjectTextWorkspaceProps) {
  return (
    <div className="text-workspace" ref={detailRef}>
      <Tabs
        value={section}
        onValueChange={(value) => onSectionChange(value as TextWorkspaceSection)}
        className="text-workspace-tabs"
      >
        <TabsList className="text-workspace-nav" aria-label="文本创作内容">
          {sectionItems.map((item) => {
            const Icon = item.icon;
            return (
              <TabsTrigger
                value={item.id}
                id={"text-section-tab-" + item.id}
                key={item.id}
                className={section === item.id ? "is-active" : ""}
              >
                <Icon size={15} />
                <span>{item.title}</span>
                <small>{item.meta}</small>
              </TabsTrigger>
            );
          })}
        </TabsList>
        <div className="text-workspace-stage">
          <TabsContent
            forceMount
            value="story"
            className="text-workspace-pane"
            id="text-section-panel-story"
          >
            <TextOverview
              bundle={bundle}
              scriptDrafts={scriptDrafts}
              onSelectEpisode={onSelectEpisode}
              onSaveStoryBible={onSaveStoryBible}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
          <TabsContent
            forceMount
            value="characters"
            className="text-workspace-pane"
            id="text-section-panel-characters"
          >
            <CharactersWorkspace
              bundle={bundle}
              onSave={onSaveCharacter}
              onRevise={onReviseCharacter}
              onLoadRevisions={(id) => onLoadRevisions("character", id)}
              onRestoreRevision={onRestoreRevision}
              busy={busy}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
          <TabsContent
            forceMount
            value="hooks"
            className="text-workspace-pane"
            id="text-section-panel-hooks"
          >
            <HooksWorkspace
              bundle={bundle}
              onSelectEpisode={onSelectEpisode}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
          <TabsContent
            forceMount
            value="script"
            className="text-workspace-pane"
            id="text-section-panel-script"
            ref={scriptRef}
          >
            <ScriptWorkspace
              key={activeEpisode?.id ?? "no-episode"}
              bundle={bundle}
              activeEpisode={activeEpisode}
              activeEpisodeId={activeEpisodeId}
              setActiveEpisode={onSetActiveEpisode}
              draft={scriptDraft}
              onDraftChange={onDraftChange}
              onSave={onSaveScript}
              onRevise={onReviseScript}
              onLoadRevisions={(id) => onLoadRevisions("episode", id)}
              onRestoreRevision={onRestoreRevision}
              busy={busy}
              onStartAIEdit={onStartAIEdit}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
