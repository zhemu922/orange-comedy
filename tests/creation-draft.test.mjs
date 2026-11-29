import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const creationDraft = await loadTypeScriptModule("src/server/creation/creation-draft.ts");

test("creation draft merge prefers model fields and applies field limits", () => {
  const result = creationDraft.mergeCreationDraft({
    modelDraft: {
      title: "  一个标题  ",
      direction: "  明确的故事方向  ",
      episodeCount: 0,
      targetDuration: 600,
      aspectRatio: "4:3",
    },
    currentDraft: {
      title: "旧标题",
      genre: "悬疑",
      episodeCount: 4,
      targetDuration: 30,
      aspectRatio: "16:9",
    },
    fallbackDirection: "用户新消息",
    message: "继续",
    reply: "方案如下",
    confirmedTurn: false,
    confirmedProposal: "3 集，每集 40 秒",
    history: [],
  });

  assert.deepEqual(result.draft, {
    title: "一个标题",
    direction: "明确的故事方向",
    genre: "悬疑",
    tone: "",
    visualStyle: "",
    episodeCount: 1,
    targetDuration: 60,
    aspectRatio: "16:9",
  });
  assert.equal(result.durationWasCapped, true);
});

test("current message duration takes priority and is clamped to the episode limit", () => {
  const result = creationDraft.mergeCreationDraft({
    modelDraft: { targetDuration: 30 },
    currentDraft: {},
    fallbackDirection: "",
    message: "每集 2 分钟",
    reply: "每集 45 秒",
    confirmedTurn: true,
    confirmedProposal: "每集 20 秒",
    history: [{ role: "user", text: "每集 15 秒" }],
  });

  assert.equal(result.draft.targetDuration, 60);
  assert.equal(result.durationWasCapped, true);
});

test("duration fallback uses a confirmed proposal before prior user messages", () => {
  const result = creationDraft.mergeCreationDraft({
    modelDraft: {},
    currentDraft: {},
    fallbackDirection: "故事方向足够长",
    message: "确认",
    reply: "确认收到",
    confirmedTurn: true,
    confirmedProposal: "每集 35 秒",
    history: [{ role: "user", text: "每集 25 秒" }],
  });

  assert.equal(result.draft.targetDuration, 35);
  assert.equal(result.durationWasCapped, false);
});

test("unconfirmed proposals are ignored and the latest user duration is restored", () => {
  const result = creationDraft.mergeCreationDraft({
    modelDraft: {},
    currentDraft: {},
    fallbackDirection: "新的故事方向",
    message: "继续",
    reply: "正在整理",
    confirmedTurn: false,
    confirmedProposal: "每集 50 秒",
    history: [
      { role: "user", text: "每集 20 秒" },
      { role: "assistant", text: "每集 40 秒" },
      { role: "user", text: "每集 30 秒" },
    ],
  });

  assert.equal(result.draft.targetDuration, 30);
});
