"use client";

import { ModelSettingsTab } from "@/components/settings/models/model-settings-types";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { modelCenterDestinations } from "./model-center-navigation";

export function ModelSettingsSidebar({
  tab,
  vendorCount,
  modelCount,
  onNavigate,
  onBack,
}: {
  tab: ModelSettingsTab;
  vendorCount: number;
  modelCount: number;
  onNavigate: (tab: ModelSettingsTab) => void;
  onBack: () => void;
}) {
  return (
    <aside className="model-settings-sidebar" aria-label="模型中心导航">
      <div className="model-sidebar-brand">
        <div className="brand-mark">
          <span className="brand-sun" />
          <span className="brand-line" />
        </div>
        <div>
          <b>
            orange<span>comedy</span>
          </b>
          <small>AI DRAMA STUDIO</small>
        </div>
      </div>
      <Button size="default" variant="outline" className="model-sidebar-workspace" onClick={onBack}>
        <ArrowLeft size={15} />
        回到工作台
      </Button>
      <span className="model-sidebar-label">模型中心</span>
      {modelCenterDestinations.map(({ id, label, icon: Icon, countKey }) => (
        <Button
          key={id}
          unstyled
          variant="default"
          size="default"
          className={tab === id ? "model-sidebar-link selected" : "model-sidebar-link"}
          aria-current={tab === id ? "page" : undefined}
          onClick={() => onNavigate(id)}
        >
          <Icon size={16} />
          <span>{label}</span>
          {countKey && <i>{countKey === "vendors" ? vendorCount : modelCount}</i>}
        </Button>
      ))}
      <div className="model-sidebar-bottom">
        <ShieldCheck size={15} />
        <span>密钥仅在服务端加密保存</span>
      </div>
    </aside>
  );
}
