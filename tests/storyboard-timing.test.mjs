import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const timing = await loadTypeScriptModule("src/lib/storyboard-timing.ts");
const normalizers = await loadTypeScriptModule("src/lib/agent-output-normalizers.ts");

async function fixture(generate) {
  const calls = [],
    progress = [];
  const storyboard = await loadTypeScriptModule("src/server/pipeline/storyboard.ts", {
    "@/lib/agents": normalizers,
    "@/lib/database": { setJobProgress: (_, event) => progress.push(event) },
    "@/lib/storyboard-timing": timing,
    "./skill-execution": {
      executeSkill: async (...args) => {
        calls.push(args);
        return generate(args[5], calls.length);
      },
    },
  });
  const context = {
    episodeNumber: 2,
    episodeTitle: "测试",
    project: { aspectRatio: "9:16" },
    characters: [],
    batch: { script: "测试剧本", contextBefore: "", contextAfter: "" },
    batchIndex: 0,
    totalBatches: 1,
    targetDuration: 60,
    precedingShots: [],
    jobId: "local-test",
    progress: 70,
    model: {},
    skill: { id: "storyboard", agent: "测试" },
  };
  return { ...storyboard, context, calls, progress };
}

function shot(duration) {
  return Object.fromEntries([
    ...[
      "sceneTitle",
      "description",
      "action",
      "composition",
      "camera",
      "imagePrompt",
      "videoPrompt",
    ].map((key) => [key, "测试"]),
    ["dialogue", ""],
    ["sound", ""],
    ["duration", duration],
  ]);
}

test("remaining-budget allocation always totals exactly 60 seconds despite rounding", () => {
  for (let count = 1; count <= 30; count += 1) {
    const batches = Array.from({ length: count }, (_, index) => ({
      script: "字".repeat(index * 7 + 1),
    }));
    let saved = 0;
    batches.forEach((_, index) => {
      const budget = timing.storyboardBatchDuration(batches, index, 60, saved);
      assert.ok(budget >= 2);
      saved += budget;
      assert.ok(saved <= 60);
    });
    assert.equal(saved, 60);
  }
});

test("resumed budget subtracts saved seconds and refuses impossible remaining work", () => {
  assert.equal(
    timing.storyboardBatchDuration([{ script: "已完成" }, { script: "未完成" }], 1, 60, 58),
    2,
  );
  assert.throws(
    () => timing.storyboardBatchDuration([{ script: "待完成" }], 0, 60, 59),
    /已保存内容保持不变/,
  );
  assert.throws(
    () => timing.validateStoryboardTiming([shot(15), shot(15), shot(15), shot(15), shot(2)], 60),
    /62 秒/,
  );
  assert.throws(() => timing.validateStoryboardTiming([shot(2.5)], 2.5), /整数/);
});

test("new batch plans merge tiny chunks while legacy checkpoint boundaries remain stable", async () => {
  const f = await fixture(() => ({}));
  const script = Array.from({ length: 40 }, () => "字".repeat(80)).join("\n\n");
  assert.equal(f.splitStoryboardScript(script).length, 40);
  const batches = f.splitStoryboardScript(script, 60);
  assert.equal(batches.length, 30);
  assert.equal(batches.map(({ script: text }) => text).join("\n\n"), script);
});

test("invalid model timing is regenerated once using explicit correction before returning shots", async () => {
  const f = await fixture((input, attempt) => {
    if (attempt === 1) return { shots: [shot(15), shot(15), shot(15), shot(14)] };
    assert.match(input.correction.reason, /59 秒/);
    assert.equal(input.targetDuration, 60);
    return { shots: [shot(15), shot(15), shot(15), shot(15)] };
  });
  const shots = await f.generateStoryboardBatch(f.context);
  assert.equal(
    shots.reduce((sum, item) => sum + item.duration, 0),
    60,
  );
  assert.equal(f.calls.length, 2);
  assert.equal(f.progress.length, 1);
});

test("two invalid responses stop without returning an invalid batch", async () => {
  const f = await fixture(() => ({ shots: [shot(15), shot(15), shot(15), shot(14)] }));
  await assert.rejects(f.generateStoryboardBatch(f.context), /必须恰好/);
  assert.equal(f.calls.length, 2);
});

test("timeout subdivision conserves its parent budget", async () => {
  const f = await fixture((input, attempt) => {
    if (attempt === 1) throw new Error("75 秒内没有收到首个响应片段");
    let remaining = input.targetDuration;
    const shots = [];
    while (remaining > 0) {
      const duration = Math.min(15, remaining);
      shots.push(shot(duration));
      remaining -= duration;
    }
    return { shots };
  });
  f.context.batch.script = "开场动作。".repeat(20);
  const shots = await f.generateStoryboardBatch(f.context);
  assert.equal(
    shots.reduce((sum, item) => sum + item.duration, 0),
    60,
  );
  assert.equal(f.calls.length, 3);
});

test("script endpoint must match exact episode duration rather than accepting 61 seconds", () => {
  const text = ["【0–20秒】", "【20–40秒】", "【40–61秒】"]
    .map((range) => `${range}\n县令拿出证据，众人惊讶。`)
    .join("\n\n");
  assert.throws(() => normalizers.normalizeScript({ script: text }, 60), /恰好 60 秒/);
  assert.doesNotThrow(() => normalizers.normalizeScript({ script: text.replace("61", "60") }, 60));
});
