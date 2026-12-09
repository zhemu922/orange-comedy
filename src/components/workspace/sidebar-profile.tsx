"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarHint } from "@/components/workspace/sidebar-hint";
import type { ProviderCapabilities as Providers } from "@/lib/types";
import { workspacePaths } from "@/lib/workspace-routes";
import {
  Film,
  ImagePlus,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Server,
  Settings2,
  UserRound,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type SettingsDestination = "text" | "image" | "video" | "vendors";

type MeUser = {
  username: string;
  displayName: string;
  isSuperAdmin?: boolean;
};

export function SidebarProfile({
  collapsed,
  providers,
  onOpenSettings,
}: {
  collapsed: boolean;
  providers: Providers;
  onOpenSettings: (tab: SettingsDestination) => void;
}) {
  const router = useRouter();
  const [user, setUser] = useState<MeUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json().catch(() => ({}))) as { user?: MeUser };
        if (!cancelled && payload.user) setUser(payload.user);
      })
      .catch(() => {
        /* ignore profile hydrate failures */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch {
      setLoggingOut(false);
    }
  }

  const title = user?.displayName || "Orange Studio";
  const subtitle = user
    ? user.isSuperAdmin
      ? `超管 · ${user.username}`
      : user.username
    : "本地创作空间";

  return (
    <div className="sidebar-bottom">
      <div className="profile-row">
        <SidebarHint enabled={collapsed} label={`${title} · ${subtitle}`}>
          <div className="avatar-small" role="img" aria-label={title}>
            {(user?.displayName || "O").slice(0, 1).toUpperCase()}
          </div>
        </SidebarHint>
        <div className="profile-copy">
          <b>{title}</b>
          <small>{subtitle}</small>
        </div>
        <DropdownMenu>
          <SidebarHint enabled={collapsed} label="账号与设置">
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="workspace-menu-trigger muted-icon"
                aria-label="打开账号菜单"
                title={collapsed ? undefined : "更多选项"}
              >
                <MoreHorizontal size={18} />
              </Button>
            </DropdownMenuTrigger>
          </SidebarHint>
          <DropdownMenuContent
            align="end"
            side="right"
            sideOffset={12}
            collisionPadding={14}
            className="workspace-menu"
            aria-label="账号与设置"
          >
            <div className="workspace-menu-heading">
              <b>模型配置</b>
              <span>选择配置项查看连接状态</span>
            </div>
            <DropdownMenuItem onSelect={() => onOpenSettings("text")}>
              <MessageCircle size={15} />
              <span>文本创作</span>
              <small className={providers.text ? "is-configured" : "is-unconfigured"}>
                {providers.text ? "已配置" : "未配置"}
              </small>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenSettings("image")}>
              <ImagePlus size={15} />
              <span>图像生成</span>
              <small className={providers.image ? "is-configured" : "is-unconfigured"}>
                {providers.image ? "已配置" : "未配置"}
              </small>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenSettings("video")}>
              <Film size={15} />
              <span>视频渲染</span>
              <small className={providers.video ? "is-configured" : "is-unconfigured"}>
                {providers.video ? "已配置" : "未配置"}
              </small>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onOpenSettings("vendors")}>
              <Server size={15} />
              <span>管理模型与工具</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="workspace-menu-separator" />
            <DropdownMenuItem onSelect={() => router.push(workspacePaths.profile)}>
              <UserRound size={15} />
              <span>账号设置</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={loggingOut}
              onSelect={(event) => {
                event.preventDefault();
                void logout();
              }}
            >
              <LogOut size={15} />
              <span>{loggingOut ? "正在退出…" : "退出登录"}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="workspace-menu-separator" />
            <div
              className={`workspace-menu-footnote ${providers.ffmpeg ? "is-configured" : "is-unconfigured"}`}
            >
              <Settings2 size={13} />
              <span>MP4 合成 {providers.ffmpeg ? "已配置" : "未配置"}</span>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
