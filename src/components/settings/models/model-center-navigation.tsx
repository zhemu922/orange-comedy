import { Button } from "@/components/ui/button";
import type { ModelSettingsTab } from "./model-settings-types";
import { Activity, Cpu, Server } from "lucide-react";

export const modelCenterDestinations: Array<{
  id: ModelSettingsTab;
  label: string;
  icon: typeof Server;
  countKey?: "vendors" | "models";
}> = [
  { id: "overview", label: "创作配置", icon: Cpu },
  { id: "vendors", label: "厂商设置", icon: Server, countKey: "vendors" },
  { id: "catalog", label: "模型目录", icon: Activity, countKey: "models" },
];

export function ModelCenterNavigation({
  tab,
  vendorCount,
  modelCount,
  onNavigate,
}: {
  tab: ModelSettingsTab;
  vendorCount: number;
  modelCount: number;
  onNavigate: (tab: ModelSettingsTab) => void;
}) {
  return (
    <nav className="model-center-nav" aria-label="模型中心页面">
      {modelCenterDestinations.map(({ id, label, icon: Icon, countKey }) => {
        const count =
          countKey === "vendors" ? vendorCount : countKey === "models" ? modelCount : null;
        return (
          <Button
            key={id}
            unstyled
            variant="default"
            size="default"
            className={tab === id ? "model-center-link selected" : "model-center-link"}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => onNavigate(id)}
          >
            <Icon size={16} />
            <span>{label}</span>
            {count !== null && <i>{count}</i>}
          </Button>
        );
      })}
    </nav>
  );
}
