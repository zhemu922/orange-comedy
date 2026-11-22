export type DirectSearchCategory =
  | "novel"
  | "short_drama"
  | "news"
  | "meme"
  | "news_meme"
  | "topic";

const explicitSearchAction = /搜索|搜一下|搜搜|查找|查一下|查查|检索|找找/;
const trendQuestion =
  /(?:有没有|有哪些|什么是|当前.{0,8}热门|最近.{0,8}热门|现在.{0,8}热门).{0,24}(?:热门|爆款|榜单|趋势|短剧|微短剧|漫剧|小说|热点|热梗|选题)/;

export function detectDirectSearch(message: string): DirectSearchCategory | null {
  const text = message.trim();
  if (/(不要|不用|无需|别).{0,8}(搜索|查|检索)/.test(text)) return null;

  // Requests to create from already-mentioned trends are creative work, not a new search.
  // An explicit search action still wins, e.g. “先搜索热门短剧，再写一个剧本”。
  const asksToCreateFromReference =
    /(?:按照|根据|基于|参考|结合).{0,36}(?:热门|爆款|榜单|趋势|刚刚|上面|这些).{0,48}(?:写|创作|生成|创建|改编|编剧|续写|剧本)/.test(
      text,
    );
  if (asksToCreateFromReference && !explicitSearchAction.test(text)) return null;
  const explicitLookupQuestion =
    /看看.{0,20}(?:热门|爆款|榜单|趋势|短剧|微短剧|漫剧|小说|热点|热梗|选题)/.test(text);
  if (!explicitSearchAction.test(text) && !trendQuestion.test(text) && !explicitLookupQuestion)
    return null;
  if (
    /(帮我分析|分析一下|整理成|改编成|转成.{0,10}(故事|剧本|选题)|给我.{0,8}(建议|灵感|方案)|继续聊|继续创作)/.test(
      text,
    ) &&
    !explicitSearchAction.test(text)
  )
    return null;

  const asksNews = /新闻|时事|热点事件|热搜/.test(text);
  const asksMeme = /网络热梗|热梗|梗图|网络梗|流行梗|流行语/.test(text);
  if (asksNews && asksMeme) return "news_meme";
  if (asksNews) return "news";
  if (asksMeme) return "meme";
  if (/(网络小说|网文|小说)/.test(text)) return "novel";
  if (/(短剧|微短剧|漫剧)/.test(text)) return "short_drama";
  if (/(话题|趋势|选题)/.test(text)) return "topic";
  return /(热门|爆款|榜单)/.test(text) ? "topic" : null;
}

export function directSearchQuery(message: string) {
  return message
    .replace(
      /(?:我有一个故事灵感|我有故事灵感|可以通过|通过|来改编|改编|帮我|找找|一下|现在|近期|看看|请|搜索|查找|有没有)/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function shouldEnableResearchTools(message: string) {
  if (detectDirectSearch(message)) return true;
  return /查证|核实.{0,20}(?:年代|史实|事实|背景|信息|来源|准确)|验证.{0,12}(?:史实|事实|信息)|历史背景|真实历史|准确资料|来源链接|打开这个网页|读取这个网页|https?:\/\//i.test(
    message,
  );
}
