import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const normalizers = await loadTypeScriptModule("src/lib/creative-chat-normalizers.ts");

test("creation confirmation accepts natural approvals and short creation commands", () => {
  for (const message of [
    "可以的，开始创作",
    "创作",
    "开始创作",
    "确认开始创作",
    "好，那就开始创作吧！",
    "请直接开始创作",
    "按这个生成",
    "就按当前方案创建项目",
    "生成剧本",
  ]) {
    assert.equal(normalizers.userRequestedCreation(message), true, message);
    assert.equal(normalizers.userConfirmedCreation(message, true), true, message);
  }
  for (const message of ["可以的", "好", "确认", "没问题", "就按这个方案"]) {
    assert.equal(normalizers.userRequestedCreation(message), false, message);
    assert.equal(normalizers.userConfirmedCreation(message, true), true, message);
    assert.equal(normalizers.userConfirmedCreation(message, false), false, message);
  }
});

test("creation confirmation does not authorize questions, revisions, or deferred work", () => {
  for (const message of [
    "不要创作",
    "先别开始创作",
    "暂时不创作",
    "等一下再开始",
    "可以的，但是改成12集再创作",
    "开始创作，不过结局需要调整",
    "可以开始创作吗？",
    "能否直接生成剧本",
    "怎么开始创作",
    "先帮我分析一下再创作",
    "生成之前先给我看大纲",
  ]) {
    assert.equal(normalizers.userRequestedCreation(message), false, message);
    assert.equal(normalizers.userConfirmedCreation(message, true), false, message);
  }
});

test("the standard story proposal confirmation cue is recognized", () => {
  assert.equal(
    normalizers.assistantRequestsConfirmation(
      "我先按这个方向推进，集数与结局仍可调整。确认开始，或指出要改哪一处。",
    ),
    true,
  );
  assert.equal(normalizers.assistantRequestsConfirmation("你更喜欢哪个故事方向？"), false);
});

test("creative transcript normalization keeps bounded structured metadata", () => {
  const transcript = normalizers.validTranscript([
    {
      role: "assistant",
      text: "方案",
      metadata: {
        processSteps: [
          { id: "step", title: "执行", detail: "完成", status: "completed" },
          { id: "invalid", title: "忽略", detail: "忽略", status: "unknown" },
        ],
        plan: { title: "短剧", targetDuration: 600, aspectRatio: "4:3" },
      },
    },
  ]);

  assert.equal(transcript.length, 1);
  assert.equal(transcript[0].metadata.processSteps.length, 1);
  assert.equal(transcript[0].metadata.plan.targetDuration, 60);
  assert.equal(transcript[0].metadata.plan.aspectRatio, "9:16");
});

test("direct research formatting returns usable source content", () => {
  const result = normalizers.formatDirectSearchReply({
    category: "short_drama",
    categoryLabel: "热门短剧",
    results: [
      {
        title: "可改编作品",
        url: "https://example.com/drama",
        snippet: "包含冲突、人物目标和可核验的榜单摘要。",
      },
    ],
    rankingEvidenceCount: 1,
  });

  assert.equal(result.research.results.length, 1);
  assert.match(result.reply, /可改编作品/);
  assert.match(result.reply, /〔原文1〕/);
});

test("creation values enforce the short drama duration ceiling", () => {
  const values = normalizers.makeCreationValues(
    {
      title: "三天倒计时",
      direction: "一名临时员工必须在截止前找回失物并面对认领争议。",
      targetDuration: 600,
    },
    {},
    "按这个方案开始，3 集，每集 10 分钟",
  );

  assert.equal(values.episodeCount, 3);
  assert.equal(values.targetDuration, 60);
});
