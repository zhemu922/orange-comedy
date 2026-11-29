"use client";
import { Button, ButtonLink } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import SelectField from "@/components/ui/select-field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

import type { AIEditRequest } from "@/components/chat/chat-types";
import { mediaUrl } from "@/lib/display-format";
import type { ProjectBundle, ShotRecord } from "@/lib/types";
import {
  AlertCircle,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Film,
  Play,
  Settings2,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

type VideoEngines = { comfyui: boolean; model: boolean };

export function PreviewWorkspace({
  bundle,
  onRender,
  onCopyPrompt,
  onSaveShot,
  busy,
  taskActive,
  videoConnected,
  videoEngines,
  ffmpegConnected,
  onConfigure,
  onStartAIEdit,
}: {
  bundle: ProjectBundle;
  onRender: (
    provider: "comfyui" | "video-model",
    shotIds?: string[],
    options?: { episodeId?: string; skipExisting?: boolean; assembleOnly?: boolean },
  ) => void;
  onCopyPrompt: (prompt: string) => void;
  onSaveShot: (id: string, patch: Partial<ShotRecord>) => Promise<boolean>;
  busy: string;
  taskActive: boolean;
  videoConnected: boolean;
  videoEngines: VideoEngines;
  ffmpegConnected: boolean;
  onConfigure: () => void;
  onStartAIEdit: (request: AIEditRequest) => void;
}) {
  const [selectedEpisodeId, setSelectedEpisodeId] = useState("");
  const [showFinal, setShowFinal] = useState(false);
  const [selectedShotId, setSelectedShotId] = useState("");
  const [selectedEngine, setSelectedEngine] = useState<"comfyui" | "video-model" | null>(null);
  const [videoPromptDrafts, setVideoPromptDrafts] = useState<Record<string, string>>({});
  const [promptSaveBusy, setPromptSaveBusy] = useState(false);
  const episode =
    bundle.episodes.find((item) => item.id === selectedEpisodeId) ?? bundle.episodes[0];
  const shots = bundle.shots.filter((shot) => shot.episodeId === episode?.id);
  const finalVideoPath =
    episode?.finalVideoPath ?? (bundle.episodes.length === 1 ? bundle.finalVideoPath : null);
  const playingFinal = showFinal && Boolean(finalVideoPath);
  const withVideo = shots.filter((shot) => shot.videoPath);
  const missingCount = shots.length - withVideo.length;
  const selectedShot = shots.find((shot) => shot.id === selectedShotId) ?? shots[0];
  const selected = Math.max(
    0,
    shots.findIndex((shot) => shot.id === selectedShot?.id),
  );
  const videoPromptDraft = selectedShot
    ? (videoPromptDrafts[selectedShot.id] ?? selectedShot.videoPrompt)
    : "";
  const totalDuration = shots.reduce((sum, shot) => sum + shot.duration, 0);
  const selectedEngineAvailable =
    selectedEngine === "comfyui"
      ? videoEngines.comfyui
      : selectedEngine === "video-model"
        ? videoEngines.model
        : false;
  const renderEngine =
    selectedEngine && selectedEngineAvailable
      ? selectedEngine
      : videoEngines.comfyui
        ? "comfyui"
        : "video-model";
  const renderEngineAvailable =
    renderEngine === "comfyui" ? videoEngines.comfyui : videoEngines.model;
  const renderEngineLabel = renderEngine === "comfyui" ? "ComfyUI" : "直连视频模型";
  async function saveVideoPrompt() {
    if (!selectedShot || promptSaveBusy) return;
    setPromptSaveBusy(true);
    try {
      await onSaveShot(selectedShot.id, { videoPrompt: videoPromptDraft });
    } finally {
      setPromptSaveBusy(false);
    }
  }
  return (
    <div className="preview-workspace">
      <div className="video-workspace-heading">
        <div>
          <div className="eyebrow">ANIMATIC & RENDER</div>
          <h2>短剧预览</h2>
          <p>按集检查镜头，补齐缺失片段后合成本集视频。</p>
        </div>
        <div className="video-workspace-actions">
          <SelectField
            label="预览分集"
            value={episode?.id ?? ""}
            options={bundle.episodes.map((item) => ({
              value: item.id,
              label: `第 ${item.number} 集 · ${item.title}`,
            }))}
            onChange={(id) => {
              setSelectedEpisodeId(id);
              setSelectedShotId("");
              setShowFinal(false);
            }}
          />
          {finalVideoPath && (
            <ButtonLink variant="ghost" href={mediaUrl(finalVideoPath)} download>
              <Download size={15} /> 下载本集 MP4
            </ButtonLink>
          )}
          {videoConnected ? (
            <>
              <Label className="render-engine-picker">
                <span>渲染引擎</span>
                <Select
                  value={renderEngine}
                  onValueChange={(value) => setSelectedEngine(value as "comfyui" | "video-model")}
                >
                  <SelectTrigger aria-label="选择视频渲染引擎">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="comfyui" disabled={!videoEngines.comfyui}>
                      ComfyUI{videoEngines.comfyui ? " · 已配置" : " · 未配置"}
                    </SelectItem>
                    <SelectItem value="video-model" disabled={!videoEngines.model}>
                      视频模型{videoEngines.model ? " · 已配置" : " · 未配置"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Label>
              <Button
                variant="default"
                onClick={() =>
                  onRender(
                    renderEngine,
                    shots.map((shot) => shot.id),
                    { episodeId: episode?.id, skipExisting: true },
                  )
                }
                disabled={
                  !renderEngineAvailable || !missingCount || taskActive || busy === "render"
                }
              >
                <Film size={16} />{" "}
                {busy === "render" ? "提交中…" : `生成本集缺失镜头（${missingCount}）`}
              </Button>
            </>
          ) : (
            <Button variant="default" onClick={onConfigure}>
              <Settings2 size={15} /> 配置视频渲染
            </Button>
          )}
          {shots.length > 0 && missingCount === 0 && (
            <Button
              onClick={() =>
                onRender(
                  renderEngine,
                  shots.map((shot) => shot.id),
                  { episodeId: episode?.id, assembleOnly: true },
                )
              }
              disabled={!ffmpegConnected || taskActive || busy === "render"}
            >
              <Film size={15} /> 合成本集 MP4
            </Button>
          )}
        </div>
      </div>
      {shots.some((shot) => shot.status === "needs_review") && (
        <div className="inline-notice" role="status">
          本集剧本已更新，请核对已有分镜与视频是否仍适用。已有素材已保留。
        </div>
      )}
      {shots.length ? (
        <div className="preview-layout">
          <div className="preview-player-shell">
            <div className="preview-stage">
              {playingFinal && finalVideoPath ? (
                <video
                  className="preview-media"
                  src={mediaUrl(finalVideoPath)}
                  controls
                  playsInline
                />
              ) : selectedShot?.videoPath ? (
                <video
                  className="preview-media"
                  key={selectedShot.id}
                  src={mediaUrl(selectedShot.videoPath)}
                  controls
                  autoPlay
                  playsInline
                />
              ) : selectedShot?.imagePath ? (
                <Image
                  className="preview-media"
                  fill
                  sizes="(max-width: 780px) 100vw, 68vw"
                  unoptimized
                  src={mediaUrl(selectedShot.imagePath)}
                  alt={selectedShot.sceneTitle}
                />
              ) : (
                <div className="preview-empty-visual">
                  <div className="preview-vignette" />
                  <div className="preview-play-mark">
                    <Play size={23} fill="currentColor" />
                  </div>
                  <span>STORYBOARD PREVIEW</span>
                  <b>{selectedShot?.sceneTitle}</b>
                  <small>未生成动态视频 · 当前为文字分镜预览</small>
                </div>
              )}
              <div className="preview-topline">
                <span>
                  <span className="record-dot" />{" "}
                  {playingFinal
                    ? "FINAL CUT"
                    : withVideo.length
                      ? "AI VIDEO"
                      : "PREVIS / STORYBOARD"}
                </span>
                <span>{bundle.aspectRatio}</span>
              </div>
            </div>
            <div className="preview-player-meta">
              <div>
                <b>
                  {playingFinal
                    ? `第 ${episode?.number} 集 · 成片`
                    : selectedShot?.sceneTitle || bundle.title}
                </b>
                <span>
                  {playingFinal ? "逐镜头视频已合成为 MP4" : selectedShot?.action || "镜头预览"}
                </span>
              </div>
              <div className="preview-player-actions">
                {selectedShot?.videoPath && (
                  <ButtonLink
                    variant="ghost"
                    size="sm"
                    href={mediaUrl(selectedShot.videoPath)}
                    download
                  >
                    <Download size={13} /> 保存当前片段
                  </ButtonLink>
                )}
                {finalVideoPath && (
                  <Button variant="ghost" size="sm" onClick={() => setShowFinal((value) => !value)}>
                    {playingFinal ? "查看当前镜头" : "播放本集成片"}
                  </Button>
                )}
                {selectedShot && videoConnected && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => {
                      if (
                        selectedShot.videoPath &&
                        !window.confirm(
                          "重新生成当前镜头可能产生费用。新片段保存成功前会保留原视频，是否继续？",
                        )
                      )
                        return;
                      onRender(renderEngine, [selectedShot.id], { episodeId: episode?.id });
                    }}
                    disabled={!renderEngineAvailable || taskActive || busy === "render"}
                  >
                    <Film size={13} />
                    {selectedShot.videoPath ? "重新生成当前镜头" : "生成当前镜头"}
                  </Button>
                )}
                <span>
                  {playingFinal
                    ? `${Math.floor(totalDuration / 60)}:${String(totalDuration % 60).padStart(2, "0")}`
                    : `${selectedShot?.duration || 0}s`}
                </span>
              </div>
            </div>
          </div>
          <aside className="preview-side">
            <div className="preview-side-head">
              <div>
                <b>镜头序列</b>
                <span>
                  {withVideo.length} / {shots.length} 个视频片段
                </span>
              </div>
              <span>
                <Clock3 size={13} /> {Math.floor(totalDuration / 60)}:
                {String(totalDuration % 60).padStart(2, "0")}
              </span>
            </div>
            <div className="preview-shot-list">
              {shots.map((shot, index) => (
                <Button
                  unstyled
                  variant="default"
                  size="default"
                  key={shot.id}
                  className={selected === index ? "preview-shot selected-shot" : "preview-shot"}
                  onClick={() => {
                    setSelectedShotId(shot.id);
                    setShowFinal(false);
                  }}
                >
                  <div className="preview-thumb">
                    {shot.imagePath ? (
                      <Image fill sizes="58px" unoptimized src={mediaUrl(shot.imagePath)} alt="" />
                    ) : shot.videoPath ? (
                      <video src={mediaUrl(shot.videoPath)} muted />
                    ) : (
                      <span>{String(shot.number).padStart(2, "0")}</span>
                    )}
                  </div>
                  <div>
                    <span>
                      EP{" "}
                      {String(
                        bundle.episodes.find((episode) => episode.id === shot.episodeId)?.number ??
                          1,
                      ).padStart(2, "0")}{" "}
                      · SHOT {String(shot.number).padStart(2, "0")}
                    </span>
                    <b>{shot.sceneTitle}</b>
                    <small>
                      {shot.duration}s ·{" "}
                      {shot.videoPath ? "视频已就绪" : shot.imagePath ? "关键帧已就绪" : "等待生成"}
                    </small>
                  </div>
                  <Play size={13} />
                </Button>
              ))}
            </div>
            <div className="preview-note">
              <Sparkles size={14} />
              <p>
                {videoConnected
                  ? `已连接视频引擎。当前选择 ${renderEngineLabel}，启动后会按镜头逐条提交生成任务。`
                  : "要生成真实动态镜头，请先配置 ComfyUI 工作流或视频模型服务；当前预览不会伪装成最终视频。"}
              </p>
            </div>
          </aside>
        </div>
      ) : (
        <div className="empty-panel">
          <Play size={22} />
          镜头序列生成后可以在这里检查节奏、字幕信息和视频片段。
        </div>
      )}
      {selectedShot && (
        <Collapsible className="video-prompt-editor">
          <CollapsibleTrigger>
            <span>
              <Film size={14} />
              当前镜头的视频提示词
            </span>
            <small>只影响视频模型 / ComfyUI 生成</small>
            <ChevronRight size={14} />
          </CollapsibleTrigger>
          <Textarea
            value={videoPromptDraft}
            onChange={(event) =>
              selectedShot &&
              setVideoPromptDrafts((current) => ({
                ...current,
                [selectedShot.id]: event.target.value,
              }))
            }
            aria-label="当前镜头的视频提示词"
            placeholder="描述镜头运动、节奏、角色动作与环境变化"
          />
          <div className="video-prompt-actions">
            <Button
              variant="link"
              className="text-action"
              onClick={() =>
                onStartAIEdit({
                  kind: "shot",
                  assetId: selectedShot.id,
                  title: `视频提示词 · ${selectedShot.sceneTitle}`,
                  field: "videoPrompt",
                  currentValues: { videoPrompt: videoPromptDraft },
                  onApply: async (_field, value) => {
                    const saved = await onSaveShot(selectedShot.id, { videoPrompt: value });
                    if (saved)
                      setVideoPromptDrafts((current) => ({ ...current, [selectedShot.id]: value }));
                    return saved;
                  },
                })
              }
            >
              <WandSparkles size={13} />
              AI 调整提示词
            </Button>
            <Button
              variant="link"
              className="text-action"
              onClick={() => onCopyPrompt(videoPromptDraft)}
              disabled={!videoPromptDraft.trim()}
            >
              <Copy size={13} /> 复制提示词
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => void saveVideoPrompt()}
              disabled={promptSaveBusy || videoPromptDraft === selectedShot.videoPrompt}
            >
              {promptSaveBusy ? "保存中…" : "保存视频提示词"}
            </Button>
          </div>
        </Collapsible>
      )}
      {videoConnected && !ffmpegConnected && (
        <div className="inline-notice">
          <Film size={14} /> {renderEngineLabel} 可以生成逐镜头视频；如需自动合成为单个 MP4，请安装
          FFmpeg 并配置 FFMPEG_PATH。
        </div>
      )}
      <div className="preview-disclaimer">
        <AlertCircle size={14} />{" "}
        {withVideo.length === shots.length && shots.length
          ? "所有分镜都已生成视频片段，可逐个播放检查。"
          : "单张关键帧或文字预览不等于 AI 视频；在视频服务完成渲染前，请勿把它当成成片。"}
      </div>
    </div>
  );
}
