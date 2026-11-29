import "server-only";

import { fetchPublic } from "./public-network";

function decodeEntities(value: string) {
  return value
    .replace(/&#x([\da-f]{1,6});?/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,7});?/g, (_, decimal: string) => String.fromCodePoint(parseInt(decimal, 10)))
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

function cleanHtml(value: string) {
  return decodeEntities(
    value
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(
        /<(?:svg|noscript|nav|footer|header)\b[^>]*>[\s\S]*?<\/(?:svg|noscript|nav|footer|header)>/gi,
        " ",
      )
      .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/article|\/section)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[\t\u00a0 ]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function xmlText(item: string, tag: string) {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = item.match(new RegExp(`<${escaped}[^>]*>([\\s\\S]*?)<\\/${escaped}>`, "i"));
  return match ? decodeEntities(match[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim()) : "";
}

export async function webSearch(queryValue: unknown) {
  const query = typeof queryValue === "string" ? queryValue.trim().slice(0, 240) : "";
  if (query.length < 2) throw new Error("搜索词至少需要 2 个字符。");
  const url = new URL("https://www.bing.com/search");
  url.searchParams.set("format", "rss");
  url.searchParams.set("q", query);
  const response = await fetchPublic(url);
  const type = String(response.headers["content-type"] ?? "");
  if (!/xml|rss|text/i.test(type)) throw new Error("搜索服务未返回可识别的结果格式。");
  const xml = response.body.toString("utf8");
  const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)]
    .slice(0, 6)
    .map((match) => ({
      title: xmlText(match[1], "title"),
      url: xmlText(match[1], "link"),
      snippet: cleanHtml(xmlText(match[1], "description")),
      publishedAt: xmlText(match[1], "pubDate"),
    }))
    .filter((item) => item.title && item.url);
  if (!items.length) throw new Error("没有检索到可用网页结果，请换一组关键词再试。");
  return { query, results: items };
}

export async function fetchWebpage(urlValue: unknown) {
  if (typeof urlValue !== "string" || urlValue.length > 2048)
    throw new Error("请提供不超过 2048 字符的公开网页链接。");
  let url: URL;
  try {
    url = new URL(urlValue);
  } catch {
    throw new Error("网页链接格式无效。");
  }
  const robotsResponse = await fetchPublic(new URL("/robots.txt", url.origin), 0, [404]);
  if (robotsResponse.status !== 404) {
    const groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }> = [];
    let agents: string[] = [];
    let rules: Array<{ allow: boolean; path: string }> = [];
    for (const rawLine of robotsResponse.body.toString("utf8").split(/\r?\n/)) {
      const line = rawLine.replace(/#.*$/, "").trim();
      const match = line.match(/^(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
      if (!match) continue;
      const key = match[1].toLowerCase();
      if (key === "user-agent") {
        if (rules.length) {
          groups.push({ agents, rules });
          agents = [];
          rules = [];
        }
        agents.push(match[2].toLowerCase());
      } else if (agents.length && match[2]) rules.push({ allow: key === "allow", path: match[2] });
    }
    if (agents.length) groups.push({ agents, rules });
    const crawlerName = "orangecomedyresearch";
    const matching = groups.filter(
      (group) =>
        group.agents.includes("*") || group.agents.some((agent) => crawlerName.includes(agent)),
    );
    const bestSpecificity = Math.max(
      0,
      ...matching.flatMap((group) =>
        group.agents.filter((agent) => agent !== "*").map((agent) => agent.length),
      ),
    );
    const applicable = matching.filter(
      (group) =>
        group.agents.includes("*") ||
        group.agents.some((agent) => agent.length === bestSpecificity),
    );
    const applicableRules = applicable
      .flatMap((group) => group.rules)
      .filter((rule) => url.pathname.startsWith(rule.path));
    const winningRule = applicableRules.sort(
      (a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow),
    )[0];
    if (winningRule && !winningRule.allow)
      throw new Error("网站 robots.txt 禁止抓取此页面，已遵守站点规则。");
  }
  const response = await fetchPublic(url);
  const type = String(response.headers["content-type"] ?? "");
  if (!/(?:text\/html|application\/xhtml\+xml|text\/plain)/i.test(type))
    throw new Error("目标不是可读取的 HTML 或纯文本网页。");
  const text = cleanHtml(response.body.toString("utf8")).slice(0, 12_000);
  if (!text) throw new Error("网页中没有可提取的正文文本。");
  return { url: url.toString(), title: text.slice(0, 120).split("\n")[0], content: text };
}
