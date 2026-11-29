import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PlugZap, Save, ShieldCheck, Video } from "lucide-react";
import type { ModelSettingsController } from "./use-model-settings";
type ViewSettings = Pick<
  ModelSettingsController,
  "videoDraft" | "setVideoDraft" | "testComfy" | "busy" | "saveComfy"
>;
export function ComfyView({ settings }: { settings: ViewSettings }) {
  const { videoDraft, setVideoDraft, testComfy, busy, saveComfy } = settings;
  return (
    <div className="video-settings-body">
      <div className="video-provider-intro">
        <div className="video-provider-icon">
          <Video size={20} />
        </div>
        <div>
          <b>ComfyUI 工作流引擎</b>
          <p>ComfyUI 与厂商视频模型并列；视频模块可以选择任一已配置引擎。</p>
        </div>
      </div>
      <div className="video-settings-grid">
        <Label className="settings-field">
          ComfyUI 地址
          <Input
            disabled={Boolean(busy)}
            value={videoDraft.baseUrl}
            onChange={(e) => setVideoDraft({ ...videoDraft, baseUrl: e.target.value })}
            placeholder="http://127.0.0.1:8188"
          />
        </Label>
      </div>
      <Label className="settings-field">
        提示词节点 ID
        <Input
          disabled={Boolean(busy)}
          value={videoDraft.promptNodeId}
          onChange={(e) => setVideoDraft({ ...videoDraft, promptNodeId: e.target.value })}
          placeholder="例如 6"
        />
      </Label>
      <Collapsible className="video-model-advanced">
        <CollapsibleTrigger>
          更多工作流参数 <small>时长、参考图和超时设置</small>
        </CollapsibleTrigger>
        <div className="video-settings-grid">
          <Label className="settings-field">
            任务超时（秒）
            <Input
              disabled={Boolean(busy)}
              type="number"
              min={30}
              max={3600}
              value={videoDraft.timeoutSeconds}
              onChange={(e) =>
                setVideoDraft({ ...videoDraft, timeoutSeconds: Number(e.target.value) })
              }
            />
          </Label>
          <Label className="settings-field">
            提示词字段
            <Input
              disabled={Boolean(busy)}
              value={videoDraft.promptField}
              onChange={(e) => setVideoDraft({ ...videoDraft, promptField: e.target.value })}
              placeholder="text"
            />
          </Label>
          <Label className="settings-field">
            时长节点 ID
            <Input
              disabled={Boolean(busy)}
              value={videoDraft.durationNodeId}
              onChange={(e) => setVideoDraft({ ...videoDraft, durationNodeId: e.target.value })}
            />
          </Label>
          <Label className="settings-field">
            时长字段
            <Input
              disabled={Boolean(busy)}
              value={videoDraft.durationField}
              onChange={(e) => setVideoDraft({ ...videoDraft, durationField: e.target.value })}
              placeholder="length"
            />
          </Label>
          <Label className="settings-field">
            参考图节点 ID
            <Input
              disabled={Boolean(busy)}
              value={videoDraft.imageNodeId}
              onChange={(e) => setVideoDraft({ ...videoDraft, imageNodeId: e.target.value })}
            />
          </Label>
          <Label className="settings-field">
            图片字段
            <Input
              disabled={Boolean(busy)}
              value={videoDraft.imageField}
              onChange={(e) => setVideoDraft({ ...videoDraft, imageField: e.target.value })}
              placeholder="image"
            />
          </Label>
        </div>
      </Collapsible>
      <Label className="settings-field workflow-json-label">
        工作流内容
        <Textarea
          disabled={Boolean(busy)}
          value={videoDraft.workflowJson}
          onChange={(e) => setVideoDraft({ ...videoDraft, workflowJson: e.target.value })}
          placeholder="粘贴从 ComfyUI 导出的 API 格式工作流 JSON。"
          spellCheck={false}
        />
      </Label>
      <div className="video-settings-actions">
        <div className="settings-actions">
          <Button variant="outline" onClick={() => void testComfy()} disabled={Boolean(busy)}>
            <PlugZap size={15} />
            {busy === "test-comfy" ? "测试中…" : "测试 ComfyUI"}
          </Button>
          <Button variant="default" onClick={() => void saveComfy()} disabled={Boolean(busy)}>
            <Save size={15} />
            {busy === "save-comfy" ? "保存中…" : "保存工作流"}
          </Button>
        </div>
        <span>ComfyUI 测试只检查服务，不提交任务。</span>
      </div>
      <div className="privacy-note">
        <ShieldCheck size={15} />
        <span>需导入可运行的视频工作流及依赖节点；生成结果保存在本地项目数据目录。</span>
      </div>
    </div>
  );
}
