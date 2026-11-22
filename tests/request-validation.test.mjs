import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { parseCreateProjectInput } = await loadTypeScriptModule("src/lib/request-validation.ts");

test("valid project creation input is normalized and bounded", () => {
  const result = parseCreateProjectInput({
    direction: "一位夜班店员发现午夜顾客来自未来",
    episodeCount: 6,
    targetDuration: 60,
    aspectRatio: "16:9",
  });
  assert.equal(result.ok, true);
  assert.equal(result.data.title, "一位夜班店员发现午夜顾客来自未来");
  assert.equal(result.data.episodeCount, 6);
  assert.equal(result.data.targetDuration, 60);
  assert.equal(result.data.aspectRatio, "16:9");
});

test("creation input rejects invalid direction, episode count and duration", () => {
  assert.equal(parseCreateProjectInput(null).ok, false);
  assert.equal(parseCreateProjectInput({ direction: "太短" }).ok, false);
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", episodeCount: 101 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", episodeCount: 2.5 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", targetDuration: 61 }).ok,
    false,
  );
  assert.equal(
    parseCreateProjectInput({ direction: "足够长的故事创作方向", targetDuration: 14 }).ok,
    false,
  );
});

test("missing optional fields use product defaults", () => {
  const result = parseCreateProjectInput({ direction: "有明确冲突的原创故事方向" });
  assert.equal(result.ok, true);
  assert.equal(result.data.episodeCount, 3);
  assert.equal(result.data.targetDuration, 60);
  assert.equal(result.data.aspectRatio, "9:16");
});
