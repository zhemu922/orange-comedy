"use client";
import { ModelSettingsSidebar } from "@/components/settings/models/model-settings-sidebar";
import { Activity, LoaderCircle, ShieldCheck } from "lucide-react";
import { CatalogView } from "./catalog-view";
import { LogsView } from "./logs-view";
import { ModelSettingsOptions } from "./model-settings-config";
import type { ModelSettingsTab } from "./model-settings-types";
import { ModelPageHeader } from "./model-settings-header";
import { ModelCenterNavigation } from "./model-center-navigation";
import { useModelSettings } from "./use-model-settings";
import { VendorsView } from "./vendors-view";
import { ModelOverview } from "./model-overview";
export default function ModelSettingsPage(options: ModelSettingsOptions) {
  const settings = useModelSettings(options);
  const { embedded = false, onBack } = options;
  const {
    router,
    tab,
    vendorDetailOpen,
    loaded,
    providers,
    navigateTab,
    configuredVendors,
    modelCount,
    assignedCount,
  } = settings;
  const isCreationTab = tab === "overview" || tab === "assignments" || tab === "comfyui";
  const navigationTab = isCreationTab ? "overview" : tab;
  const backToStudio = onBack ?? (() => router.push("/"));
  function navigateFromModelNavigation(nextTab: ModelSettingsTab) {
    if (nextTab === tab) return;
    if (vendorDetailOpen && settings.hasVendorChanges()) {
      const shouldDiscard = window.confirm(
        "当前厂商连接有未保存的修改。离开此页会放弃这些修改，继续？",
      );
      if (!shouldDiscard) return;
    }
    navigateTab(nextTab);
  }
  if (!loaded)
    return (
      <main className={`model-settings-page ${embedded ? "model-settings-embedded" : ""}`}>
        <ModelSettingsSidebar
          tab={navigationTab}
          vendorCount={configuredVendors.length}
          modelCount={modelCount}
          onNavigate={navigateFromModelNavigation}
          onBack={backToStudio}
        />
        <section className="model-settings-main">
          <ModelPageHeader onBack={backToStudio} embedded={embedded} />
          <div className="model-page-loading">
            <LoaderCircle className="spin" /> 正在读取模型中心…
          </div>
        </section>
      </main>
    );

  return (
    <main className={`model-settings-page ${embedded ? "model-settings-embedded" : ""}`}>
      <ModelSettingsSidebar
        tab={navigationTab}
        vendorCount={configuredVendors.length}
        modelCount={modelCount}
        onNavigate={navigateFromModelNavigation}
        onBack={backToStudio}
      />
      <section className="model-settings-main">
        <ModelPageHeader onBack={backToStudio} embedded={embedded} />
        <div className="model-page-content">
          <section className="model-page-title-row">
            <div>
              <span className="model-page-kicker">
                <Activity size={14} /> SETTINGS / PROVIDERS
              </span>
              <h1>
                {isCreationTab
                  ? "创作配置"
                  : tab === "vendors"
                    ? vendorDetailOpen
                      ? "厂商连接"
                      : "厂商设置"
                    : tab === "catalog"
                      ? "模型目录"
                      : tab === "logs"
                        ? "错误日志"
                        : "ComfyUI 引擎"}
              </h1>
              <p>
                {isCreationTab
                  ? "选择剧本、图片和视频使用的模型，随时在这里更换。"
                  : tab === "vendors"
                    ? vendorDetailOpen
                      ? "管理该厂商的 API 地址、密钥和连接协议。"
                      : "接入厂商、检查连接，并读取厂商提供的模型列表。"
                    : tab === "catalog"
                      ? "浏览已接入厂商的模型，按名称、厂商和用途筛选。"
                      : tab === "logs"
                        ? "查看模型连接与生成任务的失败记录；密钥等凭据会在保存前隐藏。"
                        : "配置本地 ComfyUI 工作流，与厂商视频模型并行使用。"}
              </p>
            </div>
            <div className="model-page-connection-summary">
              <span className={providers.text ? "connected" : ""}>
                <i />
                文本
              </span>
              <span className={providers.image ? "connected" : ""}>
                <i />
                图像
              </span>
              <span className={providers.video ? "connected" : ""}>
                <i />
                视频
              </span>
            </div>
          </section>
          {embedded && (
            <ModelCenterNavigation
              tab={navigationTab}
              vendorCount={configuredVendors.length}
              modelCount={modelCount}
              onNavigate={navigateFromModelNavigation}
            />
          )}
          {isCreationTab ? (
            <ModelOverview
              settings={settings}
              initialPurpose={
                tab === "assignments" ? settings.role : tab === "comfyui" ? "video" : undefined
              }
              initialEngine={tab === "comfyui" ? "comfyui" : undefined}
            />
          ) : tab === "logs" ? (
            <LogsView settings={settings} />
          ) : tab === "catalog" ? (
            <CatalogView settings={settings} />
          ) : tab === "vendors" ? (
            <VendorsView settings={settings} />
          ) : null}
          <footer className="model-page-footer">
            <span>
              <ShieldCheck size={14} /> LOCAL-FIRST · 厂商密钥服务端加密
            </span>
            <span>
              当前连接 {configuredVendors.length} 家厂商 · {modelCount} 个模型 · {assignedCount}/3
              个用途已分配
            </span>
          </footer>
        </div>
      </section>
    </main>
  );
}
