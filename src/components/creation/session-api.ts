import type { ChatMessage } from "@/components/chat/chat-types";
import { api } from "@/components/client-api";
import { creationPresets, type CreationPresetId } from "@/components/creation/creation-presets";
import type { CreationSessionRecord, ProjectRecord } from "@/lib/types";
export async function createCreativeSession(preset?: CreationPresetId) {
  const selected = creationPresets.find((item) => item.id === preset);
  const greeting: ChatMessage = {
    role: "assistant",
    text: selected
      ? `我已经载入「${selected.label}」的创作方向。先不用填写表单，我会一步一步和你确认：主角、核心冲突、世界规则、节奏和集数。你可以直接修改或回答我的问题。\n\n当前灵感是：${selected.direction}\n\n你想保留这个方向，还是先调整主角和冲突？`
      : "我们先只聊故事，不需要填写复杂表单。你可以直接说灵感，也可以让我搜索近期热门短剧、网络小说或创作话题，找故事方向。题材、人物、集数和视觉方向都会在对话里逐步确认。",
    quickReplies: selected
      ? ["搜索这个题材的近期热门趋势", "保留这个方向", "调整主角或核心冲突"]
      : ["搜索热门短剧 / 漫剧选题", "搜索热门网络小说题材", "我有一个故事灵感"],
  };
  const { session } = await api<{ session: CreationSessionRecord }>("/api/creative-chat/session", {
    method: "POST",
    body: JSON.stringify({
      id: window.crypto.randomUUID(),
      presetId: preset ?? null,
      currentDraft: null,
      greeting,
    }),
  });
  return session;
}
export async function createProjectDiscussion(project: Pick<ProjectRecord, "id" | "title">) {
  const greeting: ChatMessage = {
    role: "assistant",
    text: `继续讨论「${project.title}」。这是一条独立的项目会话，你可以在这里调整故事、角色、分集或制作方向；其他会话和已保存内容会保留。`,
    quickReplies: ["帮我梳理当前故事的问题", "我想调整一个角色", "我想调整分集节奏"],
  };
  const { session } = await api<{ session: CreationSessionRecord }>("/api/creative-chat/session", {
    method: "POST",
    body: JSON.stringify({
      id: window.crypto.randomUUID(),
      conversationType: "project",
      projectId: project.id,
      greeting,
    }),
  });
  return session;
}
