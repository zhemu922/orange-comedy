import type { CreativeResearchData, CreativeResearchItem } from "./types";
import { isRecord } from "./creative-creation-normalizers";

export function formatDirectSearchReply(payload: unknown) {
  const data = isRecord(payload) ? payload : {};
  const category = typeof data.category === "string" ? data.category : "topic";
  const categoryLabel = typeof data.categoryLabel === "string" ? data.categoryLabel : "热门选题";
  const checkedAt = typeof data.checkedAt === "string" ? data.checkedAt : "";
  const rawResults = Array.isArray(data.results) ? data.results.filter(isRecord).slice(0, 8) : [];
  const rawResultCount =
    typeof data.rawResultCount === "number" ? data.rawResultCount : rawResults.length;
  const rankingEvidenceCount =
    typeof data.rankingEvidenceCount === "number" ? data.rankingEvidenceCount : 0;
  const recentDatedCount = typeof data.recentDatedCount === "number" ? data.recentDatedCount : 0;
  const topicSignals = Array.isArray(data.topicSignals)
    ? data.topicSignals.filter(isRecord).slice(0, 8)
    : [];
  const dramaEvidence = isRecord(data.dramaEvidence) ? data.dramaEvidence : null;
  const sampleDates =
    dramaEvidence && Array.isArray(dramaEvidence.sampleDates)
      ? dramaEvidence.sampleDates.filter((item): item is string => typeof item === "string")
      : [];
  const sourceLinks = Array.isArray(data.sourceLinks)
    ? data.sourceLinks.filter(isRecord).slice(0, 5)
    : [];
  const errors = Array.isArray(data.errors)
    ? data.errors.filter((item): item is string => typeof item === "string").slice(0, 3)
    : [];
  const researchResults = rawResults.flatMap((item) => {
    const title = typeof item.title === "string" ? item.title.trim() : "";
    const url = typeof item.url === "string" ? item.url.trim() : "";
    if (!title || !url) return [];
    try {
      if (!["http:", "https:"].includes(new URL(url).protocol)) return [];
    } catch {
      return [];
    }
    return [
      {
        title,
        url,
        snippet: typeof item.snippet === "string" ? item.snippet.replace(/\s+/g, " ").trim() : "",
        publishedAt:
          typeof item.publishedAt === "string" && item.publishedAt ? item.publishedAt : undefined,
        query: typeof item.query === "string" ? item.query : undefined,
      },
    ];
  });
  const research = {
    categoryLabel,
    checkedAt,
    note: typeof data.note === "string" ? data.note : "",
    emptyMessage:
      researchResults.length === 0
        ? category === "novel"
          ? "这次没有提取到具体书目或简介。部分榜单采用动态加载或限制抓取，我不会用搜索链接冒充作品内容。"
          : rawResultCount
            ? `搜索服务返回了候选页面，但没有筛出与${categoryLabel}相关、可打开核验的具体条目。`
            : `暂时没有取得可核验的${categoryLabel}内容。`
        : "",
    results: researchResults,
    sourceLinks: sourceLinks.flatMap((item) =>
      typeof item.label === "string" && typeof item.url === "string"
        ? [{ label: item.label, url: item.url }]
        : [],
    ),
    errors,
  };
  const results = researchResults;
  let reply = `已直接搜索${categoryLabel}。`;
  if (!results.length) {
    reply +=
      category === "novel"
        ? "\n这次没有提取到可核验的具体书目和简介；平台榜单页可能需要浏览器动态加载。我会明确标出无法读取的来源，不把链接当作检索内容。"
        : rawResultCount
          ? `\n搜索服务返回了候选页面，但没有筛出与${categoryLabel}相关、可打开核验的具体条目。`
          : "\n这次没有拿到可读取的公开结果，所以不能把任何题材说成当前热门。";
  } else if (
    category === "news" ||
    category === "meme" ||
    category === "news_meme" ||
    category === "topic"
  ) {
    let checkedLabel = "";
    if (checkedAt) {
      const time = new Date(checkedAt);
      if (Number.isFinite(time.getTime()))
        checkedLabel = `，实时榜单读取于 ${time.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}`;
    }
    reply += `\n找到 ${results.length} 条与本次主题相关的公开页面${checkedLabel}${recentDatedCount ? `，另有 ${recentDatedCount} 条搜索结果标注为近 90 天内发布` : ""}。每条结果都保留了可打开的来源；是否热门需以原始平台的时间和热度数据为准。`;
  } else if (!rankingEvidenceCount) {
    reply +=
      "\n公开结果里没有发现可核对的官方榜单或明确排名，我只把它们作为选题线索，不冒充实时热榜。";
  } else {
    if (category === "short_drama" && dramaEvidence) {
      reply += `\n从 ${sampleDates.length || 1} 天的公开榜单中去重整理出 ${results.length} 部具体作品；${rankingEvidenceCount} 条保留了排名或热播指数证据。这里是第三方榜单样本，不等于全平台播放量，也不能单凭标题推断剧情质量。`;
    } else {
      reply += `\n找到 ${results.length} 条公开页面线索；其中 ${rankingEvidenceCount} 条的标题或摘要提到榜单/排名${recentDatedCount ? `，${recentDatedCount} 条的搜索索引标注为近 90 天内发布` : ""}。我只保留了可打开核验的具体条目，不把搜索链接当作热门结论。`;
    }
  }
  if (topicSignals.length) {
    const examples = topicSignals.flatMap((item) =>
      typeof item.name === "string"
        ? [
            `${item.name}（${
              typeof item.uniqueWorks === "number"
                ? `${item.uniqueWorks} 部去重作品`
                : `${typeof item.sampleDays === "number" ? item.sampleDays : 0} 天样本`
            }）`,
          ]
        : [],
    );
    if (examples.length)
      reply += `\n\n近期榜单题材分布样本：${examples.join("、")}。这是样本榜单里的出现频次，不代表全平台播放量或未来热度。`;
  }
  if (results.length)
    reply += `\n\n可直接阅读的内容摘要：\n${results
      .slice(0, 5)
      .map(
        (item, index) =>
          `${index + 1}. ${item.title}\n${item.snippet.slice(0, 260)} 〔原文${index + 1}〕`,
      )
      .join("\n\n")}\n\n可以直接回复编号继续创作；来源标记可打开原文。`;
  if (sourceLinks.length) reply += "\n\n平台入口仅用于核对统计口径，不作为创作结论。";
  if (errors.length) reply += `\n\n部分检索未完成：${errors.join("；")}`;
  reply +=
    category === "news" || category === "meme" || category === "news_meme" || category === "topic"
      ? "\n\n回复一个编号，我会把选中的热点转成不直接复刻真人和原事件的原创短剧切入点，再继续和你确认主角、冲突与结局。"
      : "\n\n你可以继续告诉我想聚焦的平台、题材或受众，我会基于这些公开线索继续整理原创选题。";
  return { reply, research };
}

export function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function normalizeResearchItem(value: unknown): CreativeResearchItem | null {
  if (!isRecord(value)) return null;
  const title = typeof value.title === "string" ? value.title.trim() : "";
  const url = typeof value.url === "string" ? value.url.trim() : "";
  if (!title || !isHttpUrl(url)) return null;
  return {
    title: title.slice(0, 240),
    url,
    snippet:
      typeof value.snippet === "string"
        ? value.snippet.replace(/\s+/g, " ").trim().slice(0, 1200)
        : "",
    ...(typeof value.publishedAt === "string" && value.publishedAt
      ? { publishedAt: value.publishedAt.slice(0, 80) }
      : {}),
    ...(typeof value.query === "string" && value.query ? { query: value.query.slice(0, 240) } : {}),
  };
}

export function mergeResearchData(
  current: CreativeResearchData | undefined,
  next: CreativeResearchData,
): CreativeResearchData {
  if (!current) return next;
  const seen = new Set<string>();
  const results = [...current.results, ...next.results].filter((item) => {
    const key = `${item.title}\n${item.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return {
    categoryLabel: "本轮工具资料",
    checkedAt: next.checkedAt ?? current.checkedAt,
    note: "本轮调用的搜索和网页工具结果已合并展示；点击资料卡可打开来源。",
    results: results.slice(0, 18),
    sourceLinks: [...(current.sourceLinks ?? []), ...(next.sourceLinks ?? [])]
      .filter(
        (item, index, source) =>
          source.findIndex((candidate) => candidate.url === item.url) === index,
      )
      .slice(0, 8),
    errors: [...(current.errors ?? []), ...(next.errors ?? [])].slice(0, 6),
  };
}

export function formatCreativeToolResearch(toolResult: {
  toolName: string;
  content: string;
}): CreativeResearchData | null {
  let data: unknown;
  try {
    data = JSON.parse(toolResult.content);
  } catch {
    return null;
  }
  if (toolResult.toolName === "search_trending_content")
    return formatDirectSearchReply(data).research;
  if (toolResult.toolName === "web_search" && isRecord(data)) {
    const query = typeof data.query === "string" ? data.query : "公开网页搜索";
    const results = Array.isArray(data.results)
      ? data.results.flatMap((item) => {
          const normalized = normalizeResearchItem(isRecord(item) ? { ...item, query } : item);
          return normalized ? [normalized] : [];
        })
      : [];
    return {
      categoryLabel: "联网搜索资料",
      note: `搜索词：${query}。结果来自公开网页，仅作为创作参考，请打开来源核验。`,
      results,
      sourceLinks: [],
      errors: results.length ? [] : ["搜索服务没有返回可展示的网页条目。"],
    };
  }
  if (toolResult.toolName === "fetch_webpage" && isRecord(data)) {
    const url = typeof data.url === "string" ? data.url : "";
    const title = typeof data.title === "string" ? data.title : "网页正文";
    const content = typeof data.content === "string" ? data.content : "";
    const item = normalizeResearchItem({
      title,
      url,
      snippet: content,
      query: "网页正文读取",
    });
    return {
      categoryLabel: "网页资料",
      note: item
        ? "已提取网页正文摘要；点击资料卡可重新打开原始页面。"
        : "网页正文已读取，但没有可展示的公开链接。",
      results: item ? [item] : [],
      sourceLinks: item ? [{ label: "打开原始网页", url: item.url }] : [],
      errors: item ? [] : ["网页没有返回可展示的标准 HTTP/HTTPS 地址。"],
    };
  }
  return null;
}

export function appendResearchSourceMarkers(
  reply: string,
  research: CreativeResearchData | undefined,
) {
  if (!research?.results.length || /〔原文\d+〕/.test(reply)) return reply;
  const markers = research.results
    .slice(0, 5)
    .map((item, index) => `${item.title} 〔原文${index + 1}〕`)
    .join("；");
  return markers ? `${reply.trim()}\n\n参考来源：${markers}` : reply;
}
