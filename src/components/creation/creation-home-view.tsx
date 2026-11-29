"use client";

import { Button } from "@/components/ui/button";
import type { ProviderCapabilities as Providers } from "@/lib/types";

import {
  ArrowRight,
  Check,
  CheckCircle2,
  Plus,
  Settings2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { creationPresets, type CreationPresetId } from "./creation-presets";
export function Welcome({
  providers,
  onNew,
  onConfigure,
}: {
  providers: Providers;
  onNew: (preset?: CreationPresetId) => void;
  onConfigure: () => void;
}) {
  return (
    <div className="welcome-screen">
      <div className="welcome-hero">
        <div className="welcome-copy">
          <div className="welcome-kicker">
            <Sparkles size={14} /> ORANGECOMEDY STUDIO
          </div>
          <h1 className="welcome-title">
            把一句灵感，
            <br />
            <span>变成可制作的短剧。</span>
          </h1>
          <p>从故事架构、分集剧本到角色设定和镜头分镜，在一个工作台里完成创作与制作准备。</p>
          {providers.text ? (
            <Button variant="default" size="lg" onClick={() => onNew()}>
              <Plus size={18} /> 开始创作会话 <ArrowRight size={16} />
            </Button>
          ) : (
            <Button variant="default" size="lg" onClick={onConfigure}>
              <Settings2 size={16} /> 连接文本模型 <ArrowRight size={16} />
            </Button>
          )}
          <div className="welcome-reassurance">
            <ShieldCheck size={15} /> 对话会先保存为会话；确认故事后再创建项目。
          </div>
        </div>
        <aside className="setup-card">
          <div className="setup-card-head">
            <div>
              <span>开始使用</span>
              <h2>先完成必要配置</h2>
            </div>
            <span className={`setup-state ${providers.text ? "is-ready" : "is-needed"}`}>
              {providers.text ? "已配置" : "需要配置"}
            </span>
          </div>
          <Button className="setup-step setup-step-primary" onClick={onConfigure}>
            <span className={providers.text ? "setup-check done" : "setup-check"}>
              {providers.text ? <Check size={13} /> : "1"}
            </span>
            <span>
              <b>
                文本模型 <small>必需</small>
              </b>
              <em>
                {providers.text
                  ? "配置已存在；建议先测试实际生成"
                  : "填写地址、模型 ID 和 API Key，然后测试"}
              </em>
            </span>
            <ArrowRight size={15} />
          </Button>
          <div className="setup-step">
            <span className={`setup-check ${providers.image ? "done" : "optional"}`}>
              {providers.image ? <Check size={13} /> : "2"}
            </span>
            <span>
              <b>
                图像生成 <small>可选</small>
              </b>
              <em>
                {providers.image
                  ? "配置已存在；建议先测试实际生成"
                  : "后续可按需添加，用于生成角色图和关键帧"}
              </em>
            </span>
            <span className="setup-later">稍后</span>
          </div>
          <div className="setup-step">
            <span className={`setup-check ${providers.video ? "done" : "optional"}`}>
              {providers.video ? <Check size={13} /> : "3"}
            </span>
            <span>
              <b>
                视频渲染 <small>可选</small>
              </b>
              <em>
                {providers.video
                  ? `配置已存在：${[providers.videoEngines.comfyui && "ComfyUI", providers.videoEngines.model && "视频模型"].filter(Boolean).join(" + ")}；建议先测试渲染`
                  : "后续可按需接入 ComfyUI 工作流或视频模型"}
              </em>
            </span>
            <span className="setup-later">稍后</span>
          </div>
          <div className="setup-card-note">
            <CheckCircle2 size={14} />
            <span>不会用固定样例冒充真实模型输出。文本模型未连接时，请先完成配置。</span>
          </div>
        </aside>
      </div>
      <section className="welcome-showcase" aria-label="创作能力预览">
        <div className="showcase-copy">
          <span className="eyebrow">
            <span className="eyebrow-mark" /> CREATIVE PIPELINE
          </span>
          <h2>
            从灵感到镜头，
            <br />
            <em>每一步都看得见。</em>
          </h2>
          <p>
            故事架构、剧本、人物、分镜和连续性审稿在同一条创作链路里运行。你可以随时暂停、编辑和继续。
          </p>
        </div>
        <div className="showcase-steps">
          {creationPresets.slice(0, 3).map((preset, index) => (
            <Button
              variant="default"
              size="default"
              key={preset.id}
              type="button"
              onClick={() => onNew(preset.id)}
              disabled={!providers.text}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <div>
                <b>{preset.label}</b>
                <small>{preset.detail}</small>
              </div>
              <ArrowRight size={14} />
            </Button>
          ))}
        </div>
      </section>
      <div className="welcome-steps">
        <div>
          <span>01</span>
          <b>独立创作会话</b>
          <small>灵感讨论会自动保存，可随时回来继续</small>
        </div>
        <div>
          <span>02</span>
          <b>模型由你选择</b>
          <small>厂商凭据独立管理，生成前可实际测试</small>
        </div>
        <div>
          <span>03</span>
          <b>流程清晰可追溯</b>
          <small>Skill、工具和每一步结果都有记录</small>
        </div>
      </div>
    </div>
  );
}
