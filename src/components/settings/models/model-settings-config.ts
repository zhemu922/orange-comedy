import type { ModelSettingsTab } from "@/components/settings/models/model-settings-types";
import type {
  ModelAssignments,
  ModelKind,
  ModelProfile,
  ModelVendor,
  VendorModelKind,
  VideoModelSettings,
  VideoProviderSettings,
} from "@/lib/types";
import { Cpu, ImagePlus, Video } from "lucide-react";
export { api as request } from "@/components/client-api";
export type { ProviderCapabilities as Providers } from "@/lib/types";
export type Tab = ModelSettingsTab;
export type Role = VendorModelKind;
export type IncomingTab =
  | "overview"
  | ModelKind
  | "video"
  | "vendors"
  | "catalog"
  | "assignments"
  | "comfyui"
  | "logs";
export type SettingsResponse = {
  models: ModelProfile[];
  vendors: ModelVendor[];
  assignments: ModelAssignments;
  video: VideoProviderSettings;
  videoModel: VideoModelSettings;
};
export type VendorDraft = Omit<ModelVendor, "hasApiKey" | "active" | "lastTestedAt"> & {
  apiKey: string;
  hasApiKey: boolean;
};
export const roles: Array<{ id: Role; label: string; icon: typeof Cpu; help: string }> = [
  { id: "text", label: "文本 / 剧本", icon: Cpu, help: "创作、剧本、分镜规划与审稿" },
  { id: "image", label: "图片生成", icon: ImagePlus, help: "角色设定图与分镜关键帧" },
  { id: "video", label: "视频生成", icon: Video, help: "逐镜头视频与成片合成" },
];
export const blankVideo = (): VideoProviderSettings => ({
  baseUrl: "http://127.0.0.1:8188",
  workflowJson: "",
  promptNodeId: "",
  promptField: "text",
  durationNodeId: "",
  durationField: "length",
  imageNodeId: "",
  imageField: "image",
  timeoutSeconds: 900,
});
export const blankVideoModel = (): VideoModelSettings => ({
  name: "",
  baseUrl: "",
  model: "",
  vendorId: "",
  modelsPath: "/v1/models",
  availableModels: [],
  submitPath: "/v1/videos",
  statusPath: "/v1/videos/{taskId}",
  authHeader: "Authorization",
  authPrefix: "Bearer ",
  modelField: "model",
  promptField: "prompt",
  durationField: "duration",
  aspectRatioField: "aspect_ratio",
  imageField: "image_url",
  taskIdPath: "id",
  statusField: "status",
  videoUrlPath: "video_url",
  errorPath: "error.message",
  successStatuses: "completed,succeeded,success",
  failureStatuses: "failed,error,cancelled",
  timeoutSeconds: 900,
  hasApiKey: false,
});
export const blankAssignments = (): ModelAssignments => ({ text: null, image: null, video: null });
export const blankData = (): SettingsResponse => ({
  models: [],
  vendors: [],
  assignments: blankAssignments(),
  video: blankVideo(),
  videoModel: blankVideoModel(),
});
export const blankVendor = (): VendorDraft => ({
  id: "",
  name: "",
  baseUrl: "",
  modelsPath: "/v1/models",
  authHeader: "Authorization",
  authPrefix: "Bearer ",
  chatCompletionsPath: "/v1/chat/completions",
  imageGenerationPath: "/v1/images/generations",
  models: [],
  apiKey: "",
  hasApiKey: false,
});
export function resolveInitialTab(initialTab: IncomingTab): Tab {
  if (
    initialTab === "overview" ||
    initialTab === "vendors" ||
    initialTab === "catalog" ||
    initialTab === "assignments" ||
    initialTab === "comfyui" ||
    initialTab === "logs"
  )
    return initialTab;
  return "assignments";
}
export function vendorDraftFrom(vendor: ModelVendor): VendorDraft {
  return { ...vendor, apiKey: "", hasApiKey: vendor.hasApiKey };
}
export function hostLabel(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}
export type ModelSettingsOptions = {
  initialVendorId?: string;
  initialTab?: IncomingTab;
  initialRole?: Role;
  embedded?: boolean;
  onNavigateTab?: (tab: IncomingTab, role: Role) => void;
  onBack?: () => void;
};
