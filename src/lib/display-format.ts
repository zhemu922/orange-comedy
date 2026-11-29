import type { JobRecord } from "@/lib/types";

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function jobLabel(job?: JobRecord) {
  if (!job) return "等待创作";
  const labels: Record<string, string> = {
    story_architect: "故事架构",
    screenwriter: "剧本编写",
    character_designer: "角色设计",
    storyboard_director: "分镜设计",
    continuity_editor: "连续性审稿",
    rendering: "视频生成",
    character_image: "角色图生成",
    shot_image: "分镜图生成",
    completed: "已完成",
    failed: "生成失败",
    queued: "排队中",
  };
  return labels[job.stage] ?? job.stage;
}

export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  if (total >= 60 && total % 60 === 0) return `${total / 60} 分钟`;
  if (total >= 60) return `${Math.floor(total / 60)} 分 ${total % 60} 秒`;
  return `${total} 秒`;
}

export function mediaUrl(path: string | null) {
  return path ? `/api/media/${path.split("/").map(encodeURIComponent).join("/")}` : "";
}
