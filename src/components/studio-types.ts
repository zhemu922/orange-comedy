import type { ProjectRecord } from "@/lib/types";

export type CreationPlan = Pick<
  ProjectRecord,
  | "title"
  | "direction"
  | "genre"
  | "tone"
  | "visualStyle"
  | "episodeCount"
  | "targetDuration"
  | "aspectRatio"
>;

export type CreativeResearchItem = {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  query?: string;
};

export type CreativeResearchData = {
  categoryLabel: string;
  checkedAt?: string;
  note?: string;
  emptyMessage?: string;
  results: CreativeResearchItem[];
  sourceLinks?: Array<{ label: string; url: string }>;
  errors?: string[];
};

export type ChatProcessStep = {
  id: string;
  title: string;
  detail: string;
  status: "running" | "completed" | "failed";
  toolName?: string;
};

export type AIEditCandidate = { field: string; value: string; notes: string };

export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  processSteps?: ChatProcessStep[];
  research?: CreativeResearchData;
  plan?: CreationPlan;
  quickReplies?: string[];
  target?: string;
  candidate?: AIEditCandidate;
  agentLabel?: string;
};

export type CreativeChatStreamEvent = {
  type: string;
  id?: string;
  sessionId?: string;
  title?: string;
  detail?: string;
  status?: ChatProcessStep["status"];
  toolName?: string;
  error?: string;
  result?: unknown;
  text?: string;
  name?: string;
  action?: string;
  agentLabel?: string;
};

export type AIEditableKind = "storyBible" | "episode" | "character" | "shot";
export type AIEditRequest = {
  kind: AIEditableKind;
  assetId: string;
  title: string;
  field?: string;
  currentValues?: Record<string, string | number>;
  onApply?: (field: string, value: string) => void | boolean | Promise<void | boolean>;
};
export type AIEditField = { key: string; label: string; value: string };
export type AIEditTarget = AIEditRequest & { fields: AIEditField[] };
