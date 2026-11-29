"use client";

import { BookOpen, Clapperboard, Film, Sparkles } from "lucide-react";

export type CreationPresetId = "premium-comic" | "live-action" | "narration" | "global-adaptation";

export const creationPresets: Array<{
  id: CreationPresetId;
  label: string;
  detail: string;
  genre: string;
  tone: string;
  visualStyle: string;
  direction: string;
  icon: typeof Film;
}> = [
  {
    id: "premium-comic",
    label: "精品漫剧",
    detail: "强冲突 · 连续悬念",
    genre: "古装传奇",
    tone: "强冲突 · 高反转 · 电影节奏",
    visualStyle: "电影感国风漫画，统一角色造型，竖屏构图",
    direction:
      "一个被抄家灭门的年轻医女，发现自己能看见每个人身上的死亡倒计时。她必须在七天内找出真正的幕后主使。",
    icon: Clapperboard,
  },
  {
    id: "live-action",
    label: "真人短剧",
    detail: "人物关系 · 情绪推进",
    genre: "家庭情感",
    tone: "情绪浓度高 · 快节奏 · 强代入",
    visualStyle: "电影感真人短剧，真实光影，细腻表演，竖屏构图",
    direction: "一位回乡接手老照相馆的女儿，在一卷未冲洗的胶片里发现母亲隐藏了三十年的秘密。",
    icon: Film,
  },
  {
    id: "narration",
    label: "漫剧解说",
    detail: "观点清楚 · 易于拆集",
    genre: "科幻冒险",
    tone: "节奏明快 · 信息清晰 · 每集有记忆点",
    visualStyle: "高完成度动态漫画，清晰构图，字幕留白，竖屏构图",
    direction: "用轻松易懂的方式讲述一座未来城市里，每个人都必须每周交换一次身份的奇妙规则。",
    icon: BookOpen,
  },
  {
    id: "global-adaptation",
    label: "转绘出海",
    detail: "视觉鲜明 · 跨文化表达",
    genre: "都市奇幻",
    tone: "视觉先行 · 国际化表达 · 强情节",
    visualStyle: "国际流媒体质感的彩色漫画，鲜明轮廓，竖屏构图",
    direction: "一名夜班便利店店员发现，午夜后进店的顾客都来自尚未发生的平行人生。",
    icon: Sparkles,
  },
];
