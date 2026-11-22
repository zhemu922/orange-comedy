import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { detectDirectSearch, shouldEnableResearchTools } = await loadTypeScriptModule(
  "src/lib/creative-chat-intent.ts",
);

test("explicit hot-content searches select the requested topic category", () => {
  assert.equal(detectDirectSearch("帮我搜索一下现在热门的短剧话题"), "short_drama");
  assert.equal(detectDirectSearch("帮我查找红果热门短剧主题"), "short_drama");
  assert.equal(detectDirectSearch("搜索热门网络小说题材"), "novel");
  assert.equal(detectDirectSearch("看看现在有没有热门的短剧"), "short_drama");
  assert.equal(shouldEnableResearchTools("搜索热门短剧 / 漫剧选题"), true);
});

test("script creation inspired by search results does not start another search", () => {
  const requests = [
    "按照热门的短剧，给我写一个剧本，一集60秒，总共30集。帮我完成一下",
    "按照热门的短剧，给我写一个剧本，开始剧本创作",
    "根据刚才搜到的榜单选一个题材，直接开始创作",
    "参考热门题材，帮我创建一个原创短剧",
    "继续创作，把故事写成完整剧本",
  ];

  for (const request of requests) {
    assert.equal(detectDirectSearch(request), null, request);
    assert.equal(shouldEnableResearchTools(request), false, request);
  }
});

test("explicit research requests remain available to the assistant", () => {
  assert.equal(shouldEnableResearchTools("帮我核实这个年代背景是否准确"), true);
  assert.equal(shouldEnableResearchTools("请读取这个网页 https://example.com/reference"), true);
  assert.equal(detectDirectSearch("先搜索热门短剧，再给我写剧本"), "short_drama");
  assert.equal(detectDirectSearch("不要搜索，直接用刚才的题材写剧本"), null);
});
