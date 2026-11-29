import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  ChevronRight,
  Eye,
  EyeOff,
  PlugZap,
  Plus,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { hostLabel } from "./model-settings-config";
import type { VendorDraft } from "./model-settings-config";
import type { ModelSettingsTab } from "./model-settings-types";
import type { ModelSettingsController } from "./use-model-settings";
type ViewSettings = Pick<
  ModelSettingsController,
  | "vendorDetailOpen"
  | "configuredVendors"
  | "navigateTab"
  | "syncVendorCatalog"
  | "addVendor"
  | "selectVendor"
  | "draft"
  | "deleteVendor"
  | "busy"
  | "setDraft"
  | "showKey"
  | "setShowKey"
  | "testVendor"
  | "hasVendorChanges"
  | "saveVendor"
>;
export function VendorsView({ settings }: { settings: ViewSettings }) {
  const {
    vendorDetailOpen,
    configuredVendors,
    navigateTab,
    syncVendorCatalog,
    addVendor,
    selectVendor,
    draft,
    deleteVendor,
    busy,
    setDraft,
    showKey,
    setShowKey,
    testVendor,
    hasVendorChanges,
    saveVendor,
  } = settings;
  function updateDraft<K extends keyof VendorDraft>(field: K, value: VendorDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
  }
  function leaveVendorEditor(nextTab: ModelSettingsTab) {
    if (
      vendorDetailOpen &&
      hasVendorChanges() &&
      !window.confirm("当前厂商连接有未保存的修改。离开此页会放弃这些修改，继续？")
    ) {
      return;
    }
    navigateTab(nextTab);
  }
  if (!vendorDetailOpen) {
    return (
      <section className="vendor-overview">
        <div className="vendor-overview-heading">
          <div>
            <span className="vendor-section-eyebrow">MODEL PROVIDERS</span>
            <h2>连接你的模型服务</h2>
            <p>管理 API 地址和密钥，检查连接并读取厂商提供的模型列表。</p>
          </div>
          <Button variant="default" onClick={addVendor}>
            <Plus size={16} />
            添加厂商
          </Button>
        </div>

        <div className="vendor-list-heading">
          <div>
            <h3>已接入厂商</h3>
            <span>{configuredVendors.length} 个连接 · 密钥仅保存在本机服务端</span>
          </div>
        </div>

        {configuredVendors.length ? (
          <div className="vendor-list">
            {configuredVendors.map((vendor) => {
              const syncing = busy === `sync-vendor:${vendor.id}`;
              return (
                <article className="vendor-list-row" key={vendor.id}>
                  <div className="vendor-list-identity">
                    <span className="vendor-provider-mark">
                      <Server size={18} />
                    </span>
                    <div>
                      <b>{vendor.name}</b>
                      <span>{hostLabel(vendor.baseUrl)}</span>
                    </div>
                  </div>
                  <div className="vendor-list-connection">
                    <span
                      className={
                        vendor.hasApiKey
                          ? "vendor-credential-state is-ready"
                          : "vendor-credential-state is-missing"
                      }
                    >
                      <i />
                      {vendor.hasApiKey ? "密钥已保存" : "需要 API Key"}
                    </span>
                    <small>
                      {vendor.hasApiKey ? "可检查连接或同步目录" : "编辑连接后添加密钥"}
                    </small>
                  </div>
                  <div className="vendor-list-model-count">
                    <b>{vendor.models.length}</b>
                    <span>目录模型</span>
                  </div>
                  <div className="vendor-list-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void syncVendorCatalog(vendor.id)}
                      disabled={!vendor.hasApiKey || Boolean(busy)}
                    >
                      <RefreshCw size={14} className={syncing ? "spin" : ""} />
                      {syncing ? "读取中" : "同步模型"}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => selectVendor(vendor)}>
                      编辑连接 <ChevronRight size={14} />
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="vendor-overview-empty">
            <div className="vendor-empty-icon">
              <Server size={22} />
            </div>
            <b>还没有接入模型厂商</b>
            <p>添加兼容 OpenAI API 的厂商或中转站，然后从目录读取可用模型。</p>
            <Button variant="default" onClick={addVendor}>
              <Plus size={15} />
              添加第一家厂商
            </Button>
          </div>
        )}

        <div className="privacy-note">
          <ShieldCheck size={15} />
          <span>服务端加密保存 API Key；连接检查只读取模型目录，不会提交生成任务。</span>
        </div>
      </section>
    );
  }

  return (
    <div className="vendor-detail-view">
      <div className="vendor-detail-toolbar">
        <Button
          variant="ghost"
          onClick={() => {
            leaveVendorEditor("vendors");
          }}
        >
          <ArrowLeft size={14} />
          所有厂商
        </Button>
        <span>{draft.id ? "编辑已接入厂商" : "新增厂商连接"}</span>
        {draft.id && (
          <Button
            size="default"
            variant="destructive"
            className="delete-config"
            onClick={() => void deleteVendor()}
            disabled={Boolean(busy)}
          >
            <Trash2 size={14} />
            删除
          </Button>
        )}
      </div>
      <div className="model-form vendor-form">
        <div className="model-form-title">
          <div>
            <span>{draft.id ? "VENDOR CONNECTION" : "NEW VENDOR"}</span>
            <h3>{draft.id ? draft.name : "添加模型厂商 / 中转站"}</h3>
            <small>
              {draft.id
                ? hostLabel(draft.baseUrl)
                : "填写名称、API 地址和密钥，保存后统一同步模型目录"}
            </small>
          </div>
        </div>
        <div className="video-settings-grid vendor-primary-grid">
          <Label className="settings-field">
            显示名称
            <Input
              value={draft.name}
              onChange={(event) => updateDraft("name", event.target.value)}
              placeholder="例如：OpenAI / 火山引擎 / 中转站"
            />
          </Label>
          <Label className="settings-field">
            API 根地址
            <Input
              value={draft.baseUrl}
              onChange={(event) => updateDraft("baseUrl", event.target.value)}
              placeholder="https://api.example.com/v1"
              autoComplete="url"
            />
          </Label>
          <Label className="settings-field">
            API Key
            <div className="secret-input">
              <Input
                type={showKey ? "text" : "password"}
                value={draft.apiKey}
                onChange={(event) => updateDraft("apiKey", event.target.value)}
                placeholder={
                  draft.hasApiKey ? "已加密保存；留空沿用当前 Key" : "填写厂商签发的 API Key"
                }
                autoComplete="new-password"
              />
              <Button
                variant="ghost"
                size="icon"
                type="button"
                onClick={() => setShowKey(!showKey)}
                aria-label={showKey ? "隐藏密钥" : "显示密钥"}
              >
                {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
              </Button>
            </div>
          </Label>
        </div>
        <Collapsible className="video-model-advanced provider-protocol-fields">
          <CollapsibleTrigger>
            高级连接选项 <small>仅当厂商不是兼容默认协议时修改</small>
          </CollapsibleTrigger>
          <div className="video-settings-grid">
            <Label className="settings-field">
              模型目录路径
              <Input
                value={draft.modelsPath}
                onChange={(event) => updateDraft("modelsPath", event.target.value)}
                placeholder="/v1/models"
              />
            </Label>
            <Label className="settings-field">
              鉴权 Header
              <Input
                value={draft.authHeader}
                onChange={(event) => updateDraft("authHeader", event.target.value)}
                placeholder="Authorization"
              />
            </Label>
            <Label className="settings-field">
              鉴权前缀
              <Input
                value={draft.authPrefix}
                onChange={(event) => updateDraft("authPrefix", event.target.value)}
                placeholder="Bearer "
              />
            </Label>
            <Label className="settings-field">
              文本对话接口
              <Input
                value={draft.chatCompletionsPath}
                onChange={(event) => updateDraft("chatCompletionsPath", event.target.value)}
                placeholder="/chat/completions"
              />
            </Label>
            <Label className="settings-field">
              图片生成接口
              <Input
                value={draft.imageGenerationPath}
                onChange={(event) => updateDraft("imageGenerationPath", event.target.value)}
                placeholder="/images/generations"
              />
            </Label>
          </div>
        </Collapsible>
        <div className="video-settings-actions vendor-verify-actions">
          <Button
            variant="outline"
            onClick={() => void testVendor()}
            disabled={Boolean(busy) || !draft.baseUrl}
          >
            <PlugZap size={15} />
            {busy === "test-vendor" ? "验证中…" : "验证 API / Key"}
          </Button>
          <span>连接测试仅读取模型目录，不会提交生成任务。</span>
        </div>
        <div className="privacy-note">
          <ShieldCheck size={15} />
          <span>连接保存在服务端的本地加密配置中；请只接入可信厂商。</span>
        </div>
      </div>
      <div className="vendor-save-bar">
        <span className={hasVendorChanges() ? "vendor-unsaved" : "vendor-saved"}>
          <i />
          {hasVendorChanges() ? "有尚未保存的连接修改" : "连接设置已保存"}
        </span>
        <Button
          variant="outline"
          onClick={() => void saveVendor()}
          disabled={Boolean(busy) || !hasVendorChanges() || !draft.name || !draft.baseUrl}
        >
          <Save size={14} />
          {busy === "save-vendor" ? "保存中…" : "保存连接"}
        </Button>
      </div>
    </div>
  );
}
