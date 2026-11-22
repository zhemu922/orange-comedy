/** Public-page evidence only. Keep parsing separate from model interpretation. */
export type ResearchPage = {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  query?: string;
};

export type DramaObservation = {
  date: string;
  rank: number;
  index: number;
  url: string;
};

export type DramaWork = {
  title: string;
  genre: string;
  source: string;
  observations: DramaObservation[];
  background: ResearchPage[];
};

function pageDate(page: ResearchPage) {
  const value =
    page.url.match(/\/(\d{4}-\d{2}-\d{2})(?:[/?#]|$)/)?.[1] ??
    page.publishedAt?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ??
    "";
  return value && Number.isFinite(Date.parse(value)) ? value : "";
}

export function parseDramaChart(page: ResearchPage): DramaWork[] {
  const content = page.snippet.replace(/\s+/g, " ").trim();
  const header = content.match(/排名\s*短剧名称\s*题材\s*当日热播指数/);
  const date = pageDate(page);
  if (!header || header.index === undefined || !date) return [];
  let source: string;
  try {
    const url = new URL(page.url);
    source = `${url.host}${url.pathname.replace(/\d{4}-\d{2}-\d{2}/g, "{date}")}`;
  } catch {
    return [];
  }
  const body = content.slice(header.index + header[0].length).split(/当日题材分布/)[0];
  const rows: DramaWork[] = [];
  const seen = new Set<string>();
  const pattern =
    /(?:^|\s)(\d{1,3})\s+(.{2,160}?)\s+(?:新\s+)?上架\s+\d{4}-\d{2}-\d{2}\s+([\u3400-\u9fff]{2,12})\s+(\d{2,12})(?=\s|$)/g;
  for (const match of body.matchAll(pattern)) {
    const rank = Number(match[1]);
    const title = match[2]
      .replace(/\s+新$/, "")
      .replace(/^([\u3400-\u9fff])\s+(?=\1)/, "")
      .trim();
    if (rank < 1 || rank > 100 || title.length < 2 || seen.has(title)) continue;
    seen.add(title);
    rows.push({
      title,
      genre: match[3],
      source,
      observations: [{ date, rank, index: Number(match[4]), url: page.url }],
      background: [],
    });
  }
  return rows;
}

export function collectDramaEvidence(pages: ResearchPage[]) {
  const works = new Map<string, DramaWork>();
  const chartUrls = new Set<string>();
  for (const page of pages) {
    const rows = parseDramaChart(page);
    if (rows.length) chartUrls.add(page.url);
    for (const row of rows) {
      const key = `${row.source}\n${row.title.replace(/\s/g, "")}`;
      const prior = works.get(key);
      if (!prior) works.set(key, row);
      else if (!prior.observations.some((item) => item.date === row.observations[0].date))
        prior.observations.push(...row.observations);
    }
  }
  const ordered = [...works.values()];
  for (const work of ordered) work.observations.sort((a, b) => b.date.localeCompare(a.date));
  ordered.sort(
    (a, b) =>
      b.observations[0].date.localeCompare(a.observations[0].date) ||
      a.observations[0].rank - b.observations[0].rank ||
      b.observations.length - a.observations.length,
  );
  const topics = new Map<string, number>();
  for (const work of ordered) topics.set(work.genre, (topics.get(work.genre) ?? 0) + 1);
  return {
    works: ordered,
    chartUrls: [...chartUrls],
    sampleDates: [
      ...new Set(ordered.flatMap((work) => work.observations.map((row) => row.date))),
    ].sort(),
    topicSignals: [...topics]
      .map(([name, uniqueWorks]) => ({ name, uniqueWorks }))
      .sort((a, b) => b.uniqueWorks - a.uniqueWorks),
  };
}

export function dramaWorkAsResearch(work: DramaWork): ResearchPage {
  const latest = work.observations[0];
  const positions = work.observations.map((row) => `${row.date} 第${row.rank}名`).join("；");
  return {
    title: work.title,
    url: latest.url,
    publishedAt: latest.date,
    query: "短剧作品榜单与故事资料",
    snippet: `题材：${work.genre}。第三方榜单观测：${positions}。最新当日热播指数 ${latest.index}（该站指标，不是播放量）。${
      work.background.length
        ? `相关故事资料：${work.background.map((page) => `${page.title}：${page.snippet}`).join("；")}`
        : "未取得可核验的故事简介；不能从标题声称已知完整剧情、受众或爆款原因。"
    }`,
  };
}

/** Bound persisted tool evidence separately from the visible conversation. */
export function researchContextFromMessages(
  messages: Array<{ role: string; metadata?: Record<string, unknown> | null }>,
) {
  return messages
    .filter((item) => item.role === "assistant" && item.metadata?.research)
    .slice(-3)
    .flatMap((item) => {
      const research = item.metadata?.research;
      if (!research || typeof research !== "object") return [];
      const data = research as Record<string, unknown>;
      const results = Array.isArray(data.results) ? data.results : [];
      return [
        {
          category: data.categoryLabel,
          checkedAt: data.checkedAt,
          sources: results.slice(0, 8).flatMap((value) => {
            if (!value || typeof value !== "object") return [];
            const row = value as Record<string, unknown>;
            if (
              typeof row.title !== "string" ||
              typeof row.url !== "string" ||
              typeof row.snippet !== "string"
            )
              return [];
            return [
              {
                title: row.title.slice(0, 240),
                url: row.url,
                content: row.snippet.slice(0, 1800),
                publishedAt: row.publishedAt,
              },
            ];
          }),
        },
      ];
    });
}
