import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { groundToolClaims, toolResultHasUsableEvidence } =
  await loadTypeScriptModule("src/lib/tool-truth.ts");

test("unsupported claims of completed searches are removed when no tool ran", () => {
  const result = groundToolClaims(
    { reply: "我刚刚搜索了热门短剧，找到三个热门题材。\n我可以继续帮你创作。" },
    [],
  );
  assert.equal(result.corrected, true);
  assert.doesNotMatch(result.value.reply, /我刚刚搜索了热门短剧/);
  assert.match(result.value.reply, /本轮没有实际执行检索/);
  assert.match(result.value.reply, /我可以继续帮你创作/);
});

test("failed searches cannot be described as successful findings", () => {
  const result = groundToolClaims(
    { reply: "搜索结果显示都市爱情最热门。\n你可以告诉我偏好的方向。" },
    [{ name: "web_search", status: "failed", hasUsableEvidence: false }],
  );
  assert.equal(result.corrected, true);
  assert.doesNotMatch(result.value.reply, /搜索结果显示/);
  assert.match(result.value.reply, /尝试了检索，但没有取得可用资料/);
});

test("completed searches with no entries are not treated as evidence", () => {
  const result = groundToolClaims({ reply: "我已经查到了三部热门作品。" }, [
    { name: "search_trending_content", status: "completed", hasUsableEvidence: false },
  ]);
  assert.equal(result.corrected, true);
  assert.doesNotMatch(result.value.reply, /我已经查到了三部/);
});

test("usable tool results permit grounded search descriptions", () => {
  const result = groundToolClaims({ reply: "搜索结果显示有三条公开页面。" }, [
    { name: "web_search", status: "completed", hasUsableEvidence: true },
  ]);
  assert.equal(result.corrected, false);
  assert.match(result.value.reply, /搜索结果显示/);
});

test("future offers and negative search outcomes are not mistaken for false claims", () => {
  const response = {
    reply: "我可以搜索相关资料。\n我没有搜索到可靠榜单。",
  };
  assert.equal(groundToolClaims(response, []).corrected, false);
});

test("evidence detection requires actual returned content", () => {
  assert.equal(toolResultHasUsableEvidence("web_search", JSON.stringify({ results: [] })), false);
  assert.equal(
    toolResultHasUsableEvidence("web_search", JSON.stringify({ results: [{ title: "作品" }] })),
    true,
  );
  assert.equal(
    toolResultHasUsableEvidence("fetch_webpage", JSON.stringify({ content: "正文" })),
    true,
  );
});
