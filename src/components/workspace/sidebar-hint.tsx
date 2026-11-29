"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReactElement } from "react";

type SidebarHintProps = {
  enabled: boolean;
  label: string;
  children: ReactElement;
};

export function SidebarHint({ enabled, label, children }: SidebarHintProps) {
  if (!enabled) return children;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side="right"
        sideOffset={10}
        collisionPadding={12}
        className="sidebar-tooltip"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
