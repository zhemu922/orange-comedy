import "server-only";

import { randomUUID } from "node:crypto";

import { fetchPublic } from "./public-network";
import { trackToolCall, type CreativeToolProgress } from "./tool-progress";
import { fetchWebpage } from "./web-content";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export async function fetchRecentShortDramaCharts(
  progress?: CreativeToolProgress,
  runId = randomUUID(),
) {
  const urls = Array.from({ length: 5 }, (_, daysAgo) => {
    const day = new Date();
    day.setDate(day.getDate() - daysAgo);
    return `https://www.duanjugongcheng.com/cn/bangdan/${day.toISOString().slice(0, 10)}`;
  });
  const settled = await Promise.allSettled(
    urls.map((url, index) =>
      trackToolCall(
        progress,
        `${runId}:short-drama-chart:${index + 1}`,
        "fetch_webpage",
        `正在调用 fetch_webpage，读取短剧榜单页面：${url}`,
        () => fetchWebpage(url),
        (page) => `fetch_webpage 已读取页面，提取 ${page.content.length} 字符。`,
      ),
    ),
  );
  return settled.flatMap((outcome, index) => {
    if (outcome.status !== "fulfilled") return [];
    const page = outcome.value;
    if (!/短剧热播榜|热播指数|完整榜单/.test(`${page.title} ${page.content.slice(0, 1600)}`))
      return [];
    const date = urls[index].split("/").at(-1) ?? "";
    const headerIndex = page.content.search(/排名\s*短剧名称\s*题材\s*当日热播指数/);
    const distributionIndex = page.content.indexOf("当日题材分布");
    const start = headerIndex >= 0 ? Math.max(0, headerIndex - 80) : 0;
    const end =
      distributionIndex > start ? distributionIndex : Math.min(page.content.length, start + 8_000);
    const snippet = page.content.slice(start, end).replace(/\s+/g, " ").trim();
    return [
      {
        title: page.title,
        url: page.url,
        snippet,
        publishedAt: date,
        query: `${date} 红果短剧热播榜`,
      },
    ];
  });
}

function extractNovelRankingItems(
  content: string,
  source: { label: string; url: string },
): Array<{ title: string; url: string; snippet: string; publishedAt: string; query: string }> {
  const seen = new Set<string>();
  const lines = content
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 4);
  return lines.flatMap((line) => {
    const match = line.match(/^(\d{1,3})[.、:：\s]+(.{2,100})$/);
    if (!match) return [];
    const rank = Number(match[1]);
    if (rank < 1 || rank > 100) return [];
    const title = match[2]
      .split(/(?:作者|作家|字数|章节|连载|完结|订阅|月票|热度)\s*[:：]?/)[0]
      .replace(/[|｜].*$/, "")
      .trim();
    if (
      title.length < 2 ||
      title.length > 70 ||
      /榜单|排行榜|月票榜|完结金榜|完整榜单|起点中文网|晋江文学城/.test(title) ||
      seen.has(title)
    )
      return [];
    seen.add(title);
    return [
      {
        title: `${rank}. ${title}`,
        url: source.url,
        snippet: `${source.label}第 ${rank} 名：${line}`,
        publishedAt: "",
        query: source.label,
      },
    ];
  });
}

export async function fetchNovelPlatformRankings(
  progress?: CreativeToolProgress,
  runId = randomUUID(),
) {
  const sources = [
    {
      url: "https://daosearch.io/qidian/rankings?lang=zh",
      label: "DaoSearch 起点月票榜（第三方整理）",
    },
    { url: "https://www.qidian.com/rank/yuepiao/", label: "起点中文网月票榜" },
    { url: "https://my.jjwxc.net/topten.php?orderstr=16&t=0", label: "晋江文学城完结金榜" },
  ];
  const settled = await Promise.allSettled(
    sources.map(({ url }, index) =>
      trackToolCall(
        progress,
        `${runId}:novel-ranking:${index + 1}`,
        "fetch_webpage",
        `正在调用 fetch_webpage，读取${sources[index].label}：${url}`,
        () => fetchWebpage(url),
        (page) => `fetch_webpage 已读取页面，提取 ${page.content.length} 字符。`,
      ),
    ),
  );
  const results: Array<{
    title: string;
    url: string;
    snippet: string;
    publishedAt: string;
    query: string;
  }> = [];
  const errors: string[] = [];
  for (const [index, outcome] of settled.entries()) {
    if (outcome.status === "rejected") {
      errors.push(
        `${sources[index].label}：${outcome.reason instanceof Error ? outcome.reason.message : "读取失败"}`,
      );
      continue;
    }
    const page = outcome.value;
    if (
      !/小说|月票|金榜|榜单|作品|排行|订阅|营养液/.test(
        `${page.title} ${page.content.slice(0, 2400)}`,
      )
    )
      continue;
    const rankingItems = extractNovelRankingItems(page.content, sources[index]);
    if (rankingItems.length) {
      results.push(...rankingItems.slice(0, 8));
      continue;
    }
    const anchor = page.content.search(/月票榜|作品积分|完结金榜|排行榜/);
    const start = anchor >= 0 ? Math.max(0, anchor - 160) : 0;
    results.push({
      title: `${sources[index].label} · ${page.title}`,
      url: page.url,
      snippet: page.content
        .slice(start, start + 1200)
        .replace(/\s+/g, " ")
        .trim(),
      publishedAt: "",
      query: sources[index].label,
    });
  }
  return { results, errors };
}

function collectHotItems(
  value: unknown,
  output: Array<Record<string, unknown>> = [],
  depth = 0,
): Array<Record<string, unknown>> {
  if (depth > 6 || output.length >= 80 || value === null || typeof value !== "object")
    return output;
  if (Array.isArray(value)) {
    for (const item of value) collectHotItems(item, output, depth + 1);
    return output;
  }
  const record = value as Record<string, unknown>;
  const title = [record.word, record.title, record.query, record.desc].find(
    (item) => typeof item === "string" && item.trim(),
  );
  if (typeof title === "string" && title.trim().length >= 2) output.push(record);
  for (const child of Object.values(record)) collectHotItems(child, output, depth + 1);
  return output;
}

export async function fetchBaiduRealtimeHotList() {
  const url = "https://top.baidu.com/api/board?platform=wise&tab=realtime";
  const response = await fetchPublic(new URL(url));
  let payload: unknown;
  try {
    payload = JSON.parse(response.body.toString("utf8"));
  } catch {
    throw new Error("百度热搜接口返回的内容不是有效 JSON。");
  }
  const rows: Array<Record<string, unknown>> = [];
  if (isRecord(payload) && isRecord(payload.data) && Array.isArray(payload.data.cards)) {
    for (const card of payload.data.cards) {
      if (!isRecord(card) || !Array.isArray(card.content)) continue;
      for (const group of card.content) {
        if (!isRecord(group) || !Array.isArray(group.content)) continue;
        for (const item of group.content) if (isRecord(item)) rows.push(item);
      }
    }
  }
  collectHotItems(payload, rows);
  const seen = new Set<string>();
  const results = rows
    .flatMap((row, index) => {
      const titleValue = [row.word, row.title, row.query].find(
        (item) => typeof item === "string" && item.trim(),
      );
      if (typeof titleValue !== "string") return [];
      const title = titleValue.trim();
      if (seen.has(title)) return [];
      seen.add(title);
      const hotValue = [row.hotScore, row.hotValue, row.hot].find(
        (item) => typeof item === "string" || typeof item === "number",
      );
      const rankValue =
        typeof row.index === "number" || typeof row.index === "string" ? row.index : index + 1;
      const description = typeof row.desc === "string" ? row.desc.trim() : "";
      return [
        {
          title,
          url: `https://www.baidu.com/s?wd=${encodeURIComponent(title)}`,
          snippet: `榜单排名：${String(rankValue)}${hotValue !== undefined ? `；热度：${String(hotValue)}` : ""}${description ? `；${description}` : ""}`,
          publishedAt: "",
          query: "百度热搜实时榜",
        },
      ];
    })
    .slice(0, 30);
  if (!results.length) throw new Error("百度热搜接口没有返回可用条目。");
  return { results, url };
}
