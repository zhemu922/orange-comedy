import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Save } from "lucide-react";
import type { ModelSettingsController } from "./use-model-settings";
export type VideoAdapterSettings = Pick<
  ModelSettingsController,
  "data" | "videoModelDraft" | "setVideoModelDraft" | "saveVideoAdapter" | "busy"
>;
export function VideoAdapterView({ settings }: { settings: VideoAdapterSettings }) {
  const { data, videoModelDraft, setVideoModelDraft, saveVideoAdapter, busy } = settings;
  return (
    <Collapsible className="video-model-advanced video-adapter-settings">
      <CollapsibleTrigger>
        视频接口映射 <small>仅当厂商接口与默认协议不兼容时展开</small>
      </CollapsibleTrigger>
      {!data.assignments.video ? (
        <div className="settings-hint">先在上方分配视频模型，再配置该厂商的异步生成接口。</div>
      ) : (
        <>
          <p className="adapter-vendor-label">
            当前视频服务：
            {data.vendors.find((item) => item.id === data.assignments.video?.vendorId)?.name} ·{" "}
            {data.assignments.video.modelId}
          </p>
          <div className="video-settings-grid">
            <Label className="settings-field">
              提交任务路径
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.submitPath}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, submitPath: e.target.value })
                }
                placeholder="/v1/videos"
              />
            </Label>
            <Label className="settings-field">
              任务查询路径
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.statusPath}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, statusPath: e.target.value })
                }
                placeholder="/v1/videos/{taskId}"
              />
              <small>必须包含 {"{taskId}"}。</small>
            </Label>
            <Label className="settings-field">
              提示词字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.promptField}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    promptField: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              模型字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.modelField}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, modelField: e.target.value })
                }
                placeholder="model；留空不发送"
              />
            </Label>
            <Label className="settings-field">
              时长字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.durationField}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    durationField: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              画面比例字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.aspectRatioField}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    aspectRatioField: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              参考图字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.imageField}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, imageField: e.target.value })
                }
              />
            </Label>
            <Label className="settings-field">
              提交返回的任务 ID 路径
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.taskIdPath}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, taskIdPath: e.target.value })
                }
                placeholder="id 或 data.task_id"
              />
            </Label>
            <Label className="settings-field">
              任务状态字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.statusField}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    statusField: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              完成视频 URL 字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.videoUrlPath}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    videoUrlPath: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              错误信息字段
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.errorPath}
                onChange={(e) =>
                  setVideoModelDraft({ ...videoModelDraft, errorPath: e.target.value })
                }
              />
            </Label>
            <Label className="settings-field">
              成功状态
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.successStatuses}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    successStatuses: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              失败状态
              <Input
                disabled={Boolean(busy)}
                value={videoModelDraft.failureStatuses}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    failureStatuses: e.target.value,
                  })
                }
              />
            </Label>
            <Label className="settings-field">
              单镜头超时（秒）
              <Input
                disabled={Boolean(busy)}
                type="number"
                min={30}
                max={3600}
                value={videoModelDraft.timeoutSeconds}
                onChange={(e) =>
                  setVideoModelDraft({
                    ...videoModelDraft,
                    timeoutSeconds: Number(e.target.value),
                  })
                }
              />
            </Label>
          </div>
          <div className="video-settings-actions">
            <span>需为异步任务接口；模型生成服务会计费，按镜头调用。</span>
            <Button
              variant="default"
              onClick={() => void saveVideoAdapter()}
              disabled={Boolean(busy)}
            >
              <Save size={15} />
              {busy === "save-video-adapter" ? "保存中…" : "保存厂商视频映射"}
            </Button>
          </div>
        </>
      )}
    </Collapsible>
  );
}
