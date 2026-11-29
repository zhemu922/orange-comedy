import "server-only";

import {
  collectDramaEvidence,
  dramaWorkAsResearch,
  type ResearchPage,
} from "@/lib/creative-research";
import { randomUUID } from "node:crypto";

import {
  fetchBaiduRealtimeHotList,
  fetchNovelPlatformRankings,
  fetchRecentShortDramaCharts,
} from "./ranking-sources";
import { trackToolCall, type CreativeToolProgress } from "./tool-progress";
import { webSearch } from "./web-content";

export async function searchTrendingContent(
  categoryValue: unknown,
  queryValue: unknown,
  progress?: CreativeToolProgress,
) {
  const runId = randomUUID();
  const category =
    categoryValue === "novel" ||
    categoryValue === "topic" ||
    categoryValue === "news" ||
    categoryValue === "meme" ||
    categoryValue === "news_meme"
      ? categoryValue
      : "short_drama";
  const categoryLabel =
    category === "novel"
      ? "热门网络小说"
      : category === "topic"
        ? "热门创作话题"
        : category === "news"
          ? "热门新闻"
          : category === "meme"
            ? "网络热梗"
            : category === "news_meme"
              ? "热门新闻 / 网络热梗"
              : "热门短剧 / 漫剧";
  const year = new Date().getFullYear();
  const extra =
    typeof queryValue === "string" ? queryValue.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  const queries =
    category === "novel"
      ? [
          `site:qidian.com/rank/yuepiao 起点中文网月票榜 作品排名 书名 简介 ${extra}`,
          `site:fanqienovel.com 番茄小说排行榜 热门作品 书名 简介 ${extra}`,
          `site:jjwxc.net 晋江文学城小说榜 完结金榜 作品排名 作品简介 ${extra}`,
          `${year} 网络文学热门作品榜单 小说题材 人气作品 ${extra}`,
          `${extra || "热门题材"} 网络小说 热门连载 作品名 故事简介 起点 晋江 番茄`,
        ]
      : category === "topic"
        ? [
            `${year} 热门话题 榜单 网络热议`,
            `${year} 社交平台 热点话题 热搜`,
            `${year} 创作选题 热门话题 趋势 ${extra}`,
          ]
        : category === "short_drama"
          ? [`site:duanjugongcheng.com/cn/bangdan ${year} 红果短剧热播榜 ${extra}`]
          : category === "news"
            ? [
                `${year} 今日热点新闻 热搜 榜单`,
                `${year} 国内国际 热点新闻 ${extra}`,
                `${year} 新闻热点 事件 趋势 ${extra}`,
              ]
            : category === "meme"
              ? [
                  `${year} 网络热梗 流行语 热搜`,
                  `${year} 抖音 微博 网络热梗`,
                  `${year} 网络流行语 热点 盘点 ${extra}`,
                ]
              : [
                  `${year} 热门新闻 网络热梗 热搜`,
                  `${year} 网络热点 流行梗 话题`,
                  `${year} 热点事件 热梗 盘点 ${extra}`,
                ];
  const settled = await Promise.allSettled(
    queries.map((query, index) =>
      trackToolCall(
        progress,
        `${runId}:web-search:${index + 1}`,
        "web_search",
        `正在调用 web_search，搜索词「${query}」。`,
        () => webSearch(query),
        (result) => `web_search 完成，返回 ${result.results.length} 条候选页面。`,
      ),
    ),
  );
  const results = new Map<string, ResearchPage>();
  const errors: string[] = [];
  let rawResultCount = 0;
  const relevance =
    category === "novel"
      ? /小说|网文|文学城|网络文学|月票榜|人气榜|畅销榜|起点中文|番茄|晋江|阅文|纵横|七猫|书名|连载榜|完结金榜|言情|玄幻|仙侠|都市|悬疑|男频|女频/
      : category === "topic"
        ? /短剧|微短剧|漫剧|题材|创作|趋势|热点|选题|热播|榜单/
        : category === "short_drama"
          ? /短剧|微短剧|漫剧|竖屏剧|小程序剧|红果短剧|DataEye|番茄短剧|九州短剧/
          : category === "news"
            ? /新闻|热搜|热点|时事|事件|日报|舆情|国际|社会|财经|科技/
            : category === "meme"
              ? /热梗|梗图|网络梗|流行语|热搜|话题|抖音|微博|表情包|互联网/
              : category === "news_meme"
                ? /新闻|热搜|热点|时事|事件|热梗|网络梗|流行语|梗图|表情包/
                : /新闻|热搜|热点|热梗|网络梗|流行语|话题|短剧|漫剧/;
  for (const [index, outcome] of settled.entries()) {
    if (outcome.status === "rejected") {
      errors.push(
        `${queries[index]}：${outcome.reason instanceof Error ? outcome.reason.message : "搜索失败"}`,
      );
      continue;
    }
    rawResultCount += outcome.value.results.length;
    for (const result of outcome.value.results) {
      try {
        const url = new URL(result.url);
        if (!/^https?:$/.test(url.protocol)) continue;
        const host = new URL(result.url).hostname;
        const trustedNovelDomain =
          category === "novel" &&
          /(?:^|\.)(?:qidian\.com|fanqienovel\.com|jjwxc\.net|daosearch\.io|wangwendashuju\.com|qimao\.com|zongheng\.com|17k\.com|shuqi\.com|hongxiu\.com|xxsy\.net|ciweimao\.com)$/i.test(
            host,
          );
        if (!trustedNovelDomain && !relevance.test(`${result.title} ${result.snippet}`)) continue;
        results.set(url.toString(), { ...result, url: url.toString(), query: queries[index] });
      } catch {
        /* Ignore malformed search-result URLs. */
      }
    }
  }
  if (category === "short_drama") {
    const fallbackPages = await fetchRecentShortDramaCharts(progress, runId).catch((error) => {
      errors.push(`读取短剧榜单：${error instanceof Error ? error.message : "读取失败"}`);
      return [];
    });
    for (const page of fallbackPages) results.set(page.url, page);
  }
  if (category === "novel" && results.size === 0) {
    const fallback = await fetchNovelPlatformRankings(progress, runId);
    for (const page of fallback.results) results.set(page.url, page);
    errors.push(...fallback.errors);
  }
  if (
    category === "news" ||
    category === "meme" ||
    category === "news_meme" ||
    category === "topic"
  ) {
    try {
      const hotList = await trackToolCall(
        progress,
        `${runId}:baidu-realtime-hot-list`,
        "fetchBaiduRealtimeHotList",
        "正在调用 fetchBaiduRealtimeHotList，读取百度实时热搜榜 JSON。",
        fetchBaiduRealtimeHotList,
        (result) => `fetchBaiduRealtimeHotList 完成，读取 ${result.results.length} 条榜单条目。`,
      );
      const hotListRelevance =
        category === "news"
          ? /新闻|热点|热搜|时事|事件|突发|政策|财经|科技|社会/
          : category === "meme"
            ? /梗|流行语|表情包|网络语|名场面|玩梗/
            : category === "news_meme"
              ? /新闻|热点|热搜|时事|事件|梗|流行语|表情包|名场面/
              : null;
      for (const item of hotList.results) {
        if (!hotListRelevance || hotListRelevance.test(`${item.title} ${item.snippet}`))
          results.set(item.url, item);
      }
    } catch (error) {
      errors.push(`百度热搜实时榜：${error instanceof Error ? error.message : "读取失败"}`);
    }
  }
  const sourceItems = [...results.values()];
  const dramaPages: ResearchPage[] = sourceItems.map((item) => ({
    title: item.title,
    url: item.url,
    snippet: item.snippet,
    publishedAt: item.publishedAt,
    query: item.query,
  }));
  const dramaEvidence = category === "short_drama" ? collectDramaEvidence(dramaPages) : null;
  const chartUrls = new Set(dramaEvidence?.chartUrls ?? []);
  const deduplicatedDramaWorks = dramaEvidence?.works.map(dramaWorkAsResearch) ?? [];
  if (category === "short_drama") {
    for (const [url] of results) {
      if (/duanjugongcheng\.com\/cn\/bangdan\//i.test(url)) results.delete(url);
    }
    for (const work of deduplicatedDramaWorks)
      results.set(work.url + "#work=" + encodeURIComponent(work.title), work);
  }
  const allItems = [...results.values()];
  const items = allItems
    .filter((item, index, source) => {
      const normalizedTitle = item.title
        .replace(/^\d+\.\s*/, "")
        .replace(/[\s·—–-]+/g, "")
        .trim()
        .toLocaleLowerCase();
      return (
        source.findIndex(
          (candidate) =>
            candidate.title
              .replace(/^\d+\.\s*/, "")
              .replace(/[\s·—–-]+/g, "")
              .trim()
              .toLocaleLowerCase() === normalizedTitle,
        ) === index
      );
    })
    .slice(0, 12);
  const rankingEvidenceCount = items.filter((item) =>
    /榜单|排行榜|热度榜|热播榜|人气榜|月票榜|畅销榜|排名/.test(`${item.title} ${item.snippet}`),
  ).length;
  const recentDatedCount = items.filter((item) => {
    const timestamp = Date.parse(item.publishedAt ?? "");
    return (
      Number.isFinite(timestamp) &&
      timestamp <= Date.now() &&
      Date.now() - timestamp <= 90 * 24 * 60 * 60 * 1000
    );
  }).length;
  const topicSignals =
    category === "short_drama"
      ? (dramaEvidence?.topicSignals.map((item) => ({
          name: item.name,
          sampleDays: dramaEvidence.sampleDates.length,
          uniqueWorks: item.uniqueWorks,
        })) ?? [])
      : [];
  const sourceLinks =
    category === "novel"
      ? [
          {
            label: "DaoSearch 起点月票榜（第三方整理）",
            url: "https://daosearch.io/qidian/rankings?lang=zh",
          },
          { label: "起点中文网月票榜", url: "https://www.qidian.com/rank/yuepiao/" },
          { label: "晋江文学城完结金榜", url: "https://my.jjwxc.net/topten.php?orderstr=16&t=0" },
        ]
      : category === "news" ||
          category === "meme" ||
          category === "news_meme" ||
          category === "topic"
        ? [{ label: "百度热搜实时榜", url: "https://top.baidu.com/board?tab=realtime" }]
        : [];
  return {
    category,
    categoryLabel,
    queries,
    rawResultCount,
    topicSignals,
    sourceLinks,
    checkedAt: new Date().toISOString(),
    note: "搜索结果是公开网页线索，不等于官方热榜；只有页面本身提供可核对的榜单和日期，才能作为当前热度证据。",
    rankingEvidenceCount,
    recentDatedCount,
    dramaEvidence:
      category === "short_drama"
        ? {
            sampleDates: dramaEvidence?.sampleDates ?? [],
            works: deduplicatedDramaWorks,
            sourceCount: chartUrls.size,
          }
        : undefined,
    errors,
    results: items,
  };
}
