import { ComfyView } from "./comfy-view";
import { VideoAdapterView, type VideoAdapterSettings } from "./video-adapter-view";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Check, Server, Video } from "lucide-react";
import { useState } from "react";
import type { Role } from "./model-settings-config";
import type { ModelSettingsController } from "./use-model-settings";

const purposeTitles = { text: "剧本创作", image: "图片生成", video: "视频生成" };

export type PurposePickerSettings = Pick<
  ModelSettingsController,
  | "data"
  | "configuredVendors"
  | "assignModel"
  | "navigateTab"
  | "busy"
  | "setError"
  | "setMessage"
  | "videoDraft"
  | "setVideoDraft"
  | "testComfy"
  | "saveComfy"
> &
  VideoAdapterSettings;

export function PurposeModelPicker({
  purpose,
  settings,
  onClose,
  onRestoreFocus,
  initialEngine,
}: {
  purpose: Role;
  settings: PurposePickerSettings;
  onClose: () => void;
  onRestoreFocus: () => void;
  initialEngine?: "vendor" | "comfyui";
}) {
  const { data, configuredVendors, assignModel, navigateTab, busy, setError } = settings;
  const assignment = data.assignments[purpose];
  const currentValue = assignment ? `${assignment.vendorId}::${assignment.modelId}` : "";
  const [selectedValue, setSelectedValue] = useState(currentValue);
  const [engine, setEngine] = useState<"vendor" | "comfyui">(
    initialEngine ??
      (purpose === "video" && !assignment && data.video.workflowJson ? "comfyui" : "vendor"),
  );
  const availableVendors = configuredVendors.filter((vendor) => vendor.active && vendor.hasApiKey);
  const initialVendorId =
    availableVendors.find((vendor) => vendor.id === assignment?.vendorId)?.id ??
    availableVendors[0]?.id ??
    "";
  const [selectedVendorId, setSelectedVendorId] = useState(initialVendorId);
  const [manual, setManual] = useState(false);
  const [manualVendor, setManualVendor] = useState(initialVendorId);
  const [manualId, setManualId] = useState("");
  const choices = availableVendors
    .filter((vendor) => vendor.id === selectedVendorId)
    .flatMap((vendor) =>
      vendor.models.map((model) => ({ vendor, model, value: `${vendor.id}::${model.id}` })),
    );
  const selectedModel = choices.find(({ value }) => value === selectedValue);
  const hasFormChanges =
    purpose === "video" &&
    (JSON.stringify(settings.videoDraft) !== JSON.stringify(data.video) ||
      JSON.stringify(settings.videoModelDraft) !== JSON.stringify(data.videoModel));

  function closePicker(discard = false) {
    if (busy) return;
    if (
      hasFormChanges &&
      !discard &&
      !window.confirm("有尚未保存的视频配置。关闭后会放弃这些修改，继续？")
    )
      return;
    settings.setVideoDraft(data.video);
    settings.setVideoModelDraft(data.videoModel);
    settings.setError("");
    onClose();
  }

  async function applySelection() {
    const value = manual ? `${manualVendor}::${manualId.trim()}` : selectedValue;
    if ((!manual && !selectedModel) || busy) return;
    if (hasFormChanges && !window.confirm("更换模型会放弃尚未保存的视频配置，继续？")) return;
    const saved = await assignModel(purpose, value);
    if (!saved) return;
    if (purpose === "video") {
      setSelectedValue(value);
      setManual(false);
    } else {
      onClose();
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) closePicker();
      }}
    >
      <DialogContent
        className="purpose-model-picker"
        showClose={!busy}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <div className="purpose-picker-heading">
          <DialogTitle>
            {purpose === "video" ? "选择视频生成方式" : `选择${purposeTitles[purpose]}模型`}
          </DialogTitle>
          <DialogDescription>
            {purpose === "video"
              ? "配置厂商视频模型或 ComfyUI；两种方式可同时保留，生成视频时选择引擎。"
              : "先选择已接入的厂商，再从该厂商的模型目录中选择默认模型。"}
          </DialogDescription>
        </div>
        <div className="purpose-picker-body">
          {purpose === "video" && (
            <div className="purpose-engine-options" role="group" aria-label="视频生成方式">
              <Button
                variant={engine === "vendor" ? "default" : "outline"}
                disabled={Boolean(busy)}
                onClick={() => setEngine("vendor")}
              >
                厂商模型
              </Button>
              <Button
                variant={engine === "comfyui" ? "default" : "outline"}
                disabled={Boolean(busy)}
                onClick={() => setEngine("comfyui")}
              >
                <Video size={17} />
                ComfyUI 工作流
              </Button>
            </div>
          )}
          {engine === "comfyui" ? (
            <ComfyView settings={settings} />
          ) : (
            <>
              <div className="purpose-picker-section-heading">
                <b>{purpose === "video" ? "厂商视频模型" : "可选模型"}</b>
                <span>{choices.length} 个</span>
              </div>
              {availableVendors.length > 0 && (
                <Label className="purpose-picker-vendor-select">
                  <span>模型厂商</span>
                  <Select
                    value={selectedVendorId}
                    onValueChange={(value) => {
                      setSelectedVendorId(value);
                      setManualVendor(value);
                    }}
                    disabled={Boolean(busy)}
                  >
                    <SelectTrigger aria-label="选择模型厂商">
                      <SelectValue placeholder="选择厂商" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableVendors.map((vendor) => (
                        <SelectItem key={vendor.id} value={vendor.id}>
                          {vendor.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Label>
              )}
              {!manual && choices.length > 0 ? (
                <div className="purpose-picker-options" role="group" aria-label="可选模型">
                  {choices.map(({ vendor, model, value }) => (
                    <Button
                      key={value}
                      unstyled
                      variant="default"
                      className="purpose-picker-option"
                      aria-pressed={selectedValue === value}
                      disabled={Boolean(busy)}
                      onClick={() => {
                        setSelectedValue(value);
                        setError("");
                      }}
                    >
                      <span className="purpose-picker-check">
                        {selectedValue === value && <Check size={15} />}
                      </span>
                      <span className="purpose-picker-model">
                        <b>{model.name}</b>
                        <small>
                          {vendor.name} · {model.id}
                        </small>
                      </span>
                      {currentValue === value && (
                        <span className="purpose-picker-current">当前使用</span>
                      )}
                    </Button>
                  ))}
                </div>
              ) : !manual ? (
                <div className="purpose-picker-empty">
                  <Server size={24} />
                  <b>{availableVendors.length ? "该厂商还没有模型目录" : "先接入一家模型厂商"}</b>
                  <p>
                    {availableVendors.length
                      ? "保存厂商连接时会自动同步；也可手动填写厂商提供的模型 ID。"
                      : "保存厂商的 API 地址和密钥后，即可获取模型。"}
                  </p>
                </div>
              ) : null}
              {availableVendors.length > 0 && (
                <>
                  <Button
                    variant="ghost"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      setManual(!manual);
                      if (!manual) setManualVendor(selectedVendorId);
                      setError("");
                    }}
                  >
                    {manual ? "从模型列表选择" : "手动填写模型 ID"}
                  </Button>
                  {manual && (
                    <div className="purpose-manual-fields">
                      <Label className="settings-field">
                        厂商
                        <Select
                          value={manualVendor}
                          onValueChange={setManualVendor}
                          disabled={Boolean(busy)}
                        >
                          <SelectTrigger aria-label="模型所属厂商">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {availableVendors.map((v) => (
                              <SelectItem value={v.id} key={v.id}>
                                {v.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Label>
                      <Label className="settings-field">
                        模型 ID
                        <Input
                          value={manualId}
                          maxLength={200}
                          disabled={Boolean(busy)}
                          onChange={(event) => setManualId(event.target.value)}
                          placeholder="填写厂商提供的准确模型 ID"
                        />
                      </Label>
                    </div>
                  )}
                  <p className="model-overview-note">
                    保存即确认此模型用于{purposeTitles[purpose]}
                    ，请以厂商文档为准；此操作不会调用生成接口。
                  </p>
                </>
              )}
              {purpose === "video" && currentValue && selectedValue === currentValue && !manual && (
                <VideoAdapterView settings={settings} />
              )}
            </>
          )}
        </div>
        <div className="purpose-picker-footer">
          {!availableVendors.length && (
            <Button
              variant="ghost"
              disabled={Boolean(busy)}
              onClick={() => {
                if (
                  hasFormChanges &&
                  !window.confirm("有尚未保存的视频配置。离开后会放弃这些修改，继续？")
                )
                  return;
                closePicker(true);
                navigateTab("vendors");
              }}
            >
              接入厂商
            </Button>
          )}
          <div>
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => closePicker(true)}>
              取消
            </Button>
            {engine === "vendor" && (
              <Button
                variant="default"
                disabled={
                  Boolean(busy) ||
                  (manual
                    ? !manualVendor || !manualId.trim()
                    : !selectedModel || selectedValue === currentValue)
                }
                onClick={() => void applySelection()}
              >
                {busy ? "保存中…" : `用于${purposeTitles[purpose]}`}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
