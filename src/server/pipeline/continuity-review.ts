import "server-only";

import { normalizeReview } from "@/lib/agents";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill } from "@/lib/skills";
import type { ProjectRecord, ReviewReport } from "@/lib/types";

import { executeSkill } from "./skill-execution";
const REVIEW_STREAM_TIMEOUT_MS = 118_000;
const REVIEW_MAX_OUTPUT_TOKENS = 2_400;

const continuityReviewInstruction =
  '做证据化制作前审查，不替用户打艺术偏好分。逐项核对用户约束、故事因果/终局兑现、规则代价、人物动机与事实、剧本可演性与时长、每镜剧本依据、动作交接、外观连续性、静帧/视频提示词可执行性。每个问题引用集数和字段/镜头，说明制作或理解后果，并给最小可执行修改；无证据的问题不写。score 只衡量材料内部一致性与制作准备度，不代表市场价值或生成成功率；summary 说明检查范围与材料缺口。最多列 12 个最重要的问题，summary 不超过 120 字。输出 {"score":0,"summary":"...","issues":[{"severity":"high|medium|low","category":"...","issue":"...","evidence":"...","suggestion":"..."}],"strengths":["..."]}。只审查输入材料，不声称修复或检查未提供的图/视频。';

export async function runContinuityReview(
  jobId: string,
  input: {
    bible: NonNullable<ProjectRecord["storyBible"]>;
    creativeBrief?: ProjectRecord["creativeBrief"];
    characters: unknown[];
    episodes: unknown[];
    shots: unknown[];
  },
  model: NonNullable<ReturnType<typeof getModelProfile>>,
  skill: ReturnType<typeof getCreativeSkill>,
): Promise<ReviewReport> {
  const raw = await executeSkill<Partial<ReviewReport>>(
    jobId,
    "continuity_editor",
    90,
    "continuity-review",
    continuityReviewInstruction,
    input,
    model,
    skill,
    {
      streamTimeoutMs: REVIEW_STREAM_TIMEOUT_MS,
      maxOutputTokens: REVIEW_MAX_OUTPUT_TOKENS,
    },
  );
  return normalizeReview(raw);
}
