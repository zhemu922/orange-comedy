export type ProjectStatus = "draft" | "generating" | "ready" | "failed";
export type JobStatus = "queued" | "running" | "completed" | "failed";

export interface ProjectRecord {
  id: string;
  title: string;
  direction: string;
  genre: string;
  tone: string;
  visualStyle: string;
  aspectRatio: string;
  episodeCount: number;
  targetDuration: number;
  creativeBrief: CreativeConversationMemory | null;
  status: ProjectStatus;
  generationMode: "ai" | "demo";
  finalVideoPath: string | null;
  storyBible: StoryBible | null;
  review: ReviewReport | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreativeConversationMemory {
  confirmedFacts: string[];
  workingAssumptions: string[];
  openQuestions: string[];
  summary: string;
}

export interface CreativeResearchItem {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  query?: string;
}

export interface CreativeResearchData {
  categoryLabel: string;
  checkedAt?: string;
  note?: string;
  emptyMessage?: string;
  results: CreativeResearchItem[];
  sourceLinks?: Array<{ label: string; url: string }>;
  errors?: string[];
}

export interface StoryBible {
  logline: string;
  world: string;
  seasonArc: string;
  visualContract: string;
  audience: string;
}

export interface EpisodeRecord {
  finalVideoPath?: string | null;
  id: string;
  projectId: string;
  number: number;
  title: string;
  hook: string;
  outline: string;
  foreshadowing?: string;
  cliffhanger: string;
  script: string;
  status: string;
}

export interface CharacterRecord {
  id: string;
  projectId: string;
  name: string;
  role: string;
  age: string;
  description: string;
  personality: string;
  motivation: string;
  visualDescription: string;
  turnaroundPrompt: string;
  voice: string;
  palette: string;
  costume: string;
  negativePrompt: string;
  imagePath: string | null;
}

export interface ShotRecord {
  id: string;
  episodeId: string;
  projectId: string;
  number: number;
  sceneTitle: string;
  description: string;
  action: string;
  composition: string;
  camera: string;
  dialogue: string;
  sound: string;
  imagePrompt: string;
  videoPrompt: string;
  duration: number;
  imagePath: string | null;
  videoPath: string | null;
  status: string;
}

export type AssetRevisionType = "episode" | "character" | "shot";
export interface AssetRevisionRecord {
  id: string;
  projectId: string;
  assetType: AssetRevisionType;
  assetId: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ReviewIssue {
  severity: "high" | "medium" | "low";
  category: string;
  issue: string;
  evidence: string;
  suggestion: string;
}

export interface ReviewReport {
  score: number | null;
  summary: string;
  issues: ReviewIssue[];
  strengths: string[];
}

export interface JobEvent {
  id: string;
  jobId: string;
  stage: string;
  status: string;
  progress: number;
  message: string;
  agentName?: string | null;
  skillId?: string | null;
  toolName?: string | null;
  provider?: string | null;
  detail?: string | null;
  createdAt: string;
}

export interface ProjectChatRecord {
  role: "user" | "assistant";
  text: string;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface CreationSessionRecord {
  id: string;
  conversationType: "creation" | "project";
  presetId: string | null;
  currentDraft: Record<string, unknown> | null;
  creativeBrief: CreativeConversationMemory | null;
  awaitingConfirmation: boolean;
  status: "draft" | "created";
  projectId: string | null;
  messages: ProjectChatRecord[];
  updatedAt: string;
}

export interface CreativeSessionSummary {
  id: string;
  conversationType: "creation" | "project";
  status: "draft" | "created";
  projectId: string | null;
  projectTitle: string | null;
  title: string;
  preview: string;
  messageCount: number;
  updatedAt: string;
}

export type ModelKind = "text" | "image";
export type VendorModelKind = ModelKind | "video";

export interface VendorModel {
  id: string;
  name: string;
  capabilities: VendorModelKind[];
}

export interface ModelVendor {
  id: string;
  name: string;
  baseUrl: string;
  modelsPath: string;
  authHeader: string;
  authPrefix: string;
  chatCompletionsPath: string;
  imageGenerationPath: string;
  models: VendorModel[];
  hasApiKey: boolean;
  active: boolean;
  lastTestedAt: string | null;
  videoAdapter?: VendorVideoAdapter;
}

export type VendorVideoAdapter = Omit<
  VideoModelSettings,
  "vendorId" | "name" | "baseUrl" | "model" | "modelsPath" | "availableModels" | "hasApiKey"
>;

export interface ModelAssignments {
  text: { vendorId: string; modelId: string } | null;
  image: { vendorId: string; modelId: string } | null;
  video: { vendorId: string; modelId: string } | null;
}

export interface ModelProfile {
  id: string;
  kind: ModelKind;
  name: string;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  authHeader?: string;
  authPrefix?: string;
  chatCompletionsPath?: string;
  imageGenerationPath?: string;
  modelsPath?: string;
  active: boolean;
  lastTestedAt: string | null;
}

export interface VideoProviderSettings {
  baseUrl: string;
  workflowJson: string;
  promptNodeId: string;
  promptField: string;
  durationNodeId: string;
  durationField: string;
  imageNodeId: string;
  imageField: string;
  timeoutSeconds: number;
}

export interface VideoModelSettings {
  vendorId?: string;
  name: string;
  baseUrl: string;
  model: string;
  modelsPath: string;
  availableModels: string[];
  submitPath: string;
  statusPath: string;
  authHeader: string;
  authPrefix: string;
  modelField: string;
  promptField: string;
  durationField: string;
  aspectRatioField: string;
  imageField: string;
  taskIdPath: string;
  statusField: string;
  videoUrlPath: string;
  errorPath: string;
  successStatuses: string;
  failureStatuses: string;
  timeoutSeconds: number;
  hasApiKey: boolean;
}

export interface JobRecord {
  id: string;
  projectId: string;
  kind: string;
  status: JobStatus;
  stage: string;
  progress: number;
  error: string | null;
  payload?: Record<string, unknown> | null;
  workerId?: string | null;
  createdAt: string;
  updatedAt: string;
  events: JobEvent[];
}

export type JobProgressSnapshot = Pick<
  JobRecord,
  | "id"
  | "projectId"
  | "kind"
  | "status"
  | "stage"
  | "progress"
  | "error"
  | "createdAt"
  | "updatedAt"
> & {
  latestEvent: JobEvent | null;
};

export interface ErrorLogRecord {
  id: string;
  createdAt: string;
  module: string;
  action: string;
  statusCode: number | null;
  message: string;
}

export interface ProjectBundle extends ProjectRecord {
  episodes: EpisodeRecord[];
  characters: CharacterRecord[];
  shots: ShotRecord[];
  jobs: JobRecord[];
  chatMessages: ProjectChatRecord[];
}

export type ProviderCapabilities = {
  text: boolean;
  image: boolean;
  video: boolean;
  ffmpeg: boolean;
  videoEngines: { comfyui: boolean; model: boolean };
};
