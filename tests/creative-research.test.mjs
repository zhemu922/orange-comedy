import { test } from "node:test";
import assert from "node:assert/strict";
import { loadTypeScriptModule } from "./typescript-loader.mjs";

const { collectDramaEvidence, parseDramaChart, researchContextFromMessages } =
  await loadTypeScriptModule("src/lib/creative-research.ts");

const source = "https://www.duanjugongcheng.com/cn/bangdan/2026-11-22";
const chart = (date, rows) => ({
  title: `${date} 红果短剧热播榜 TOP100`,
  url: `https://www.duanjugongcheng.com/cn/bangdan/${date}`,
  snippet: `完整榜单 全部题材 都市爱情 玄幻仙侠 家庭伦理 排名 短剧名称 题材 当日热播指数 ${rows} 当日题材分布 都市爱情`,
});

test("daily drama charts become unique works with dated rank evidence", () => {
  const pages = [
    chart(
      "2026-11-22",
      "1 谁 谁让这个文盲修仙的第七季 新 上架 2026-11-21 玄幻仙侠 10695 2 穿 穿越八零，我把娘俩宠成宝 上架 2026-11-08 年代爱情 8241",
    ),
    chart(
      "2026-11-21",
      "1 穿 穿越八零，我把娘俩宠成宝 新 上架 2026-11-08 年代爱情 8751 2 谁 谁让这个文盲修仙的第七季 上架 2026-11-21 玄幻仙侠 10002",
    ),
  ];
  const evidence = collectDramaEvidence(pages);
  assert.equal(evidence.works.length, 2);
  assert.equal(evidence.sampleDates.length, 2);
  assert.deepEqual(
    evidence.works.map((work) => work.title).sort(),
    ["谁让这个文盲修仙的第七季", "穿越八零，我把娘俩宠成宝"].sort(),
  );
  const romance = evidence.works.find((work) => work.genre === "年代爱情");
  assert.equal(romance.observations.length, 2);
  assert.deepEqual(
    romance.observations.map((item) => [item.date, item.rank, item.index]),
    [
      ["2026-11-22", 2, 8241],
      ["2026-11-21", 1, 8751],
    ],
  );
  assert.deepEqual(evidence.topicSignals, [
    { name: "玄幻仙侠", uniqueWorks: 1 },
    { name: "年代爱情", uniqueWorks: 1 },
  ]);
});

test("navigation genre lists are not mistaken for sampled chart topics", () => {
  assert.deepEqual(
    parseDramaChart({
      title: "热门短剧榜",
      url: source,
      snippet:
        "全部题材 都市爱情 玄幻仙侠 家庭伦理 种田经营 排名 短剧名称 题材 当日热播指数 页面内容未读取",
    }),
    [],
  );
});

test("bounded research evidence survives in later creation context", () => {
  const context = researchContextFromMessages([
    {
      role: "assistant",
      metadata: {
        research: {
          categoryLabel: "热门短剧",
          checkedAt: "2026-11-22T12:00:00.000Z",
          results: [{ title: "榜单作品", url: source, snippet: "第 1 名" }],
        },
      },
    },
  ]);
  assert.equal(context.length, 1);
  assert.equal(context[0].sources[0].title, "榜单作品");
  assert.equal(context[0].sources[0].content, "第 1 名");
});
