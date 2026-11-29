import { Button } from "@/components/ui/button";
import { ArrowUpRight, Cpu, ImagePlus, Video } from "lucide-react";
import { useRef, useState } from "react";
import type { Role } from "./model-settings-config";
import { PurposeModelPicker, type PurposePickerSettings } from "./purpose-model-picker";
import type { ModelSettingsController } from "./use-model-settings";

const purposes = [
  { id: "text", title: "剧本创作", description: "灵感创作、剧本与分镜规划", icon: Cpu },
  { id: "image", title: "图片生成", description: "角色设定图与分镜关键帧", icon: ImagePlus },
  { id: "video", title: "视频生成", description: "使用厂商模型或本地 ComfyUI 工作流", icon: Video },
] as const;

type OverviewSettings = PurposePickerSettings & Pick<ModelSettingsController, "providers">;

export function ModelOverview({
  settings,
  initialPurpose,
  initialEngine,
}: {
  settings: OverviewSettings;
  initialPurpose?: Role;
  initialEngine?: "vendor" | "comfyui";
}) {
  const { data, providers } = settings;
  const [editingPurpose, setEditingPurpose] = useState<Role | null>(initialPurpose ?? null);
  const pickerTrigger = useRef<HTMLButtonElement | null>(null);

  return (
    <section className="model-overview" aria-label="创作用途配置">
      <div className="model-purpose-grid">
        {purposes.map(({ id, title, description, icon: Icon }) => {
          const assignment = data.assignments[id];
          const vendor = assignment && data.vendors.find((item) => item.id === assignment.vendorId);
          const model = vendor?.models.find((item) => item.id === assignment?.modelId);
          const comfyConfigured = id === "video" && providers.videoEngines.comfyui;
          const hasConfiguration = Boolean(assignment || comfyConfigured);

          return (
            <article className="model-purpose-card" key={id} aria-label={`${title}配置`}>
              <div className="model-purpose-card-heading">
                <span className="model-purpose-icon">
                  <Icon size={22} />
                </span>
                <span
                  className={
                    hasConfiguration ? "model-purpose-state configured" : "model-purpose-state"
                  }
                >
                  {hasConfiguration ? "已配置" : "未配置"}
                </span>
              </div>
              <div className="model-purpose-intro">
                <h2>{title}</h2>
                <p>{description}</p>
              </div>
              <div className="model-purpose-current">
                <span>当前配置</span>
                {assignment ? (
                  <>
                    <b>
                      {vendor?.name ?? "已保存的厂商"} · {model?.name ?? assignment.modelId}
                    </b>
                    <code>{assignment.modelId}</code>
                    {vendor && (!vendor.active || !vendor.hasApiKey) && (
                      <small>厂商连接需要检查</small>
                    )}
                  </>
                ) : !comfyConfigured ? (
                  <>
                    <b>尚未选择{id === "video" ? "生成方式" : "模型"}</b>
                    <p>
                      {id === "video" ? "可接入厂商模型或 ComfyUI。" : "从已接入的模型中选择。"}
                    </p>
                  </>
                ) : null}
                {comfyConfigured && (
                  <div className="model-purpose-comfy">
                    <b>ComfyUI · 已保存工作流</b>
                    <span>{data.video.baseUrl}</span>
                  </div>
                )}
              </div>
              <div className="model-purpose-actions">
                <Button
                  variant="default"
                  onClick={(event) => {
                    pickerTrigger.current = event.currentTarget;
                    settings.setError("");
                    settings.setMessage("");
                    setEditingPurpose(id);
                  }}
                >
                  {id === "video" ? "选择生成方式" : assignment ? "更换模型" : "选择模型"}
                  <ArrowUpRight size={15} />
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <p className="model-overview-note">
        这里展示已保存的配置；实际可用性以服务检查或生成结果为准。
      </p>
      {editingPurpose && (
        <PurposeModelPicker
          key={editingPurpose}
          purpose={editingPurpose}
          initialEngine={initialEngine}
          settings={settings}
          onClose={() => {
            setEditingPurpose(null);
            if (initialPurpose) settings.navigateTab("overview");
          }}
          onRestoreFocus={() => pickerTrigger.current?.focus()}
        />
      )}
    </section>
  );
}
