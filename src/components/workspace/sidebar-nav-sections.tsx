"use client";

import { Button } from "@/components/ui/button";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import type { ProviderCapabilities as Providers } from "@/lib/types";
import type { SettingsTab, StudioModule } from "@/lib/workspace-routes";
import { ChartColumn, Layers3, ScrollText, Server, Shield, Trash2, Users } from "lucide-react";

export function SidebarToolsSection({
  collapsed,
  studioModule,
  modelTab,
  providers,
  skillCount,
  onOpenSkills,
  onOpenModels,
}: {
  collapsed: boolean;
  studioModule: StudioModule;
  modelTab: SettingsTab;
  providers: Providers;
  skillCount: number;
  onOpenSkills: () => void;
  onOpenModels: () => void;
}) {
  return (
    <section className="sidebar-menu-section sidebar-tools-section" aria-label="创作工具">
      <div className="side-section-label side-section-spaced">创作工具</div>
      <SidebarHint enabled={collapsed} label="Skill 模块">
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "skills" ? "side-link-active" : ""}`}
          aria-label="Skill 模块"
          onClick={onOpenSkills}
        >
          <Layers3 size={17} /> <span>Skill 模块</span>
          <span className="side-count">{skillCount}</span>
        </Button>
      </SidebarHint>
      <SidebarHint enabled={collapsed} label="模型与工具">
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link model-settings-nav-link ${studioModule === "models" && modelTab !== "logs" ? "side-link-active" : ""}`}
          aria-label="模型与工具"
          onClick={onOpenModels}
        >
          <Server size={17} /> <span>模型与工具</span>
          <span className="side-count">
            {providers.videoEngines.model || providers.text || providers.image ? "已连接" : "配置"}
          </span>
        </Button>
      </SidebarHint>
    </section>
  );
}

export function SidebarManagementSection({
  collapsed,
  studioModule,
  modelTab,
  trashCount,
  isSuperAdmin,
  onOpenLogs,
  onOpenTrash,
  onOpenTeam,
  onOpenCosts,
  onOpenAdmin,
}: {
  collapsed: boolean;
  studioModule: StudioModule;
  modelTab: SettingsTab;
  trashCount: number;
  isSuperAdmin: boolean;
  onOpenLogs: () => void;
  onOpenTrash: () => void;
  onOpenTeam: () => void;
  onOpenCosts: () => void;
  onOpenAdmin: () => void;
}) {
  return (
    <section className="sidebar-menu-section sidebar-management-section" aria-label="管理">
      <div className="side-section-label side-section-spaced">管理</div>
      {isSuperAdmin ? (
        <SidebarHint enabled={collapsed} label="用户管理">
          <Button
            unstyled
            variant="default"
            size="default"
            className="side-link"
            aria-label="用户管理"
            onClick={onOpenAdmin}
          >
            <Shield size={17} /> <span>用户管理</span>
          </Button>
        </SidebarHint>
      ) : null}
      <SidebarHint enabled={collapsed} label="团队与预算">
        <Button
          unstyled
          variant="default"
          size="default"
          className="side-link"
          aria-label="团队与预算"
          onClick={onOpenTeam}
        >
          <Users size={17} /> <span>团队与预算</span>
        </Button>
      </SidebarHint>
      <SidebarHint enabled={collapsed} label="成本看板">
        <Button
          unstyled
          variant="default"
          size="default"
          className="side-link"
          aria-label="成本看板"
          onClick={onOpenCosts}
        >
          <ChartColumn size={17} /> <span>成本看板</span>
        </Button>
      </SidebarHint>
      <SidebarHint enabled={collapsed} label="错误日志">
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "models" && modelTab === "logs" ? "side-link-active" : ""}`}
          aria-label="错误日志"
          onClick={onOpenLogs}
        >
          <ScrollText size={17} /> <span>错误日志</span>
        </Button>
      </SidebarHint>
      <SidebarHint enabled={collapsed} label="回收站">
        <Button
          unstyled
          variant="default"
          size="default"
          className={`side-link ${studioModule === "trash" ? "side-link-active" : ""}`}
          aria-label="回收站"
          onClick={onOpenTrash}
        >
          <Trash2 size={17} /> <span>回收站</span>
          {trashCount > 0 && <span className="side-count">{trashCount}</span>}
        </Button>
      </SidebarHint>
    </section>
  );
}
