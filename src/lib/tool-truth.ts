export type ToolExecutionRecord = {
  name: string;
  status: "completed" | "failed";
  hasUsableEvidence: boolean;
};

const lookupAction = /(?:搜索|检索|查询|查找|查阅|浏览|联网|读取|抓取|打开|访问|查)/;
const lookupClaim =
  /(?:我|我们|本轮|本次|刚才|刚刚|已|已经).{0,18}(?:搜索|检索|查询|查找|查阅|浏览|联网|读取|抓取|打开|访问|查).{0,14}(?:了|过|到|网页|页面|来源|资料|榜单|结果)?|(?:搜索|检索|查询|抓取|读取|浏览)(?:结果|资料|来源|页面|网页).{0,12}(?:显示|表明|发现|找到|证明)|(?:我|我们).{0,14}(?:查到|找到|发现|看到).{0,12}(?:网页|资料|榜单|结果|来源|排名)/;
const lookupNegation = /(?:没有|未(?:能|曾|找到|获取)?|尚未|并未|无法|不能|不曾|没查到|没找到)/;
const lookupOffer = /我.{0,12}(?:可以|能|会|将|愿意).{0,8}(?:搜索|检索|查询|查找|查阅|浏览|联网)/;

function hasUsableResearchEvidence(records: ToolExecutionRecord[]) {
  return records.some((record) => record.status === "completed" && record.hasUsableEvidence);
}

function hasLookupAttempt(records: ToolExecutionRecord[]) {
  return records.length > 0;
}

/** Remove positive lookup claims unless a lookup actually returned usable evidence. */
export function groundToolClaims<T>(
  value: T,
  records: ToolExecutionRecord[],
  trustedEvidence = false,
) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return { value, corrected: false };
  const response = value as Record<string, unknown>;
  const textFields = ["reply", "notes"].filter((field) => typeof response[field] === "string");
  if (!textFields.length) return { value, corrected: false };

  const evidenceExists = hasUsableResearchEvidence(records);
  const attemptExists = hasLookupAttempt(records);
  if (evidenceExists || trustedEvidence) return { value, corrected: false };

  let corrected = false;
  const correctedResponse = { ...response };
  for (const field of textFields) {
    const pieces = String(response[field]).split(/(?<=[。！？.!?])|(?=\n)|(?<=\n)/g);
    const safePieces = pieces.map((piece) => {
      if (
        !lookupClaim.test(piece) ||
        lookupNegation.test(piece) ||
        lookupOffer.test(piece) ||
        !lookupAction.test(piece)
      )
        return piece;
      corrected = true;
      return "";
    });
    correctedResponse[field] = safePieces.join("").trim();
  }
  if (!corrected) return { value, corrected: false };

  const note = attemptExists
    ? "说明：本轮尝试了检索，但没有取得可用资料；以下内容不是经本轮联网核验的结论。"
    : "说明：本轮没有实际执行检索；以下内容不是实时搜索结果。";
  const field = typeof correctedResponse.reply === "string" ? "reply" : "notes";
  correctedResponse[field] = [correctedResponse[field], note].filter(Boolean).join("\n\n");
  return {
    value: correctedResponse as T,
    corrected: true,
  };
}

export function toolResultHasUsableEvidence(name: string, content: string) {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return false;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const record = data as Record<string, unknown>;
  if (name === "fetch_webpage")
    return typeof record.content === "string" && record.content.trim().length > 0;
  return Array.isArray(record.results) && record.results.length > 0;
}
