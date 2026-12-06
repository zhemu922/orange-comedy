"use client";

import { api } from "@/components/client-api";
import type { ChatModelKind } from "@/components/chat/chat-types";
import { COMPOSER_KIND_LABEL, type ChatModelOption } from "@/components/chat/composer-modality";
import type { ModelAssignments, ModelVendor } from "@/lib/types";
import { useEffect, useMemo, useState } from "react";

export type { ChatModelOption, ComposerModalitySlot } from "@/components/chat/composer-modality";
export {
  buildComposerModalitySlots,
  resolveChatModelKind,
  resolveComposerModality,
} from "@/components/chat/composer-modality";

type SettingsSnapshot = {
  vendors: ModelVendor[];
  assignments: ModelAssignments;
  video?: { workflowJson?: string };
  videoModel?: { model?: string; name?: string };
};

function optionId(kind: ChatModelKind, vendorId: string, modelId: string) {
  return `${kind}:${vendorId}::${modelId}`;
}

function modelMatchesKind(
  capabilities: Array<"text" | "image" | "video"> | undefined,
  kind: ChatModelKind,
  vendorId: string,
  assignedVendorId: string | undefined,
) {
  if (capabilities?.length) return capabilities.includes(kind);
  // Untagged catalog entries: only borrow from the assigned vendor for that kind.
  return kind === "text" && Boolean(assignedVendorId) && vendorId === assignedVendorId;
}

/** Assigned defaults plus catalog models for one modality (for detail-revision switching). */
function buildKindCatalogOptions(
  data: SettingsSnapshot | null,
  kind: ChatModelKind,
): ChatModelOption[] {
  if (!data) return [];
  const options: ChatModelOption[] = [];
  const seen = new Set<string>();

  function push(option: ChatModelOption) {
    if (seen.has(option.id)) return;
    seen.add(option.id);
    options.push(option);
  }

  const assignment = data.assignments[kind];
  if (assignment) {
    const vendor = data.vendors.find((item) => item.id === assignment.vendorId);
    const model = vendor?.models.find((item) => item.id === assignment.modelId);
    push({
      id: optionId(kind, assignment.vendorId, assignment.modelId),
      kind,
      modelId: assignment.modelId,
      label: model?.name || assignment.modelId,
      meta: `${COMPOSER_KIND_LABEL[kind]} · ${vendor?.name ?? "当前默认"}`,
    });
  }

  for (const vendor of data.vendors) {
    if (!vendor.active || !vendor.hasApiKey) continue;
    for (const model of vendor.models) {
      if (!modelMatchesKind(model.capabilities, kind, vendor.id, assignment?.vendorId)) continue;
      push({
        id: optionId(kind, vendor.id, model.id),
        kind,
        modelId: model.id,
        label: model.name || model.id,
        meta: `${COMPOSER_KIND_LABEL[kind]} · ${vendor.name}`,
      });
    }
  }

  if (kind === "video") {
    if (data.videoModel?.model?.trim()) {
      push({
        id: optionId("video", "legacy:video-model", data.videoModel.model),
        kind: "video",
        modelId: data.videoModel.model,
        label: data.videoModel.name || data.videoModel.model,
        meta: "视频 · 直连模型",
      });
    }
    if (data.video?.workflowJson?.trim()) {
      push({
        id: "video:comfyui::workflow",
        kind: "video",
        modelId: "ComfyUI",
        label: "ComfyUI 工作流",
        meta: "视频 · 本地渲染",
      });
    }
  }

  return options;
}

export function useChatModelOptions(enabled: boolean, kind: ChatModelKind = "text") {
  const [data, setData] = useState<SettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    void api<SettingsSnapshot>("/api/settings", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setData(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled]);

  const options = useMemo(() => buildKindCatalogOptions(data, kind), [data, kind]);
  return { options, loading };
}
