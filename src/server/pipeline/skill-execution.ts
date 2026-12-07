import "server-only";

import { callAgent } from "@/lib/agents";
import { getJob, setJobProgress } from "@/lib/database";
import { getModelProfile } from "@/lib/model-settings";
import { getCreativeSkill, resolveMatchedSkill, type SkillDefinition } from "@/lib/skills";
import type { SkillMatchContext } from "@/lib/skill-match";
import type { CreativeSkillId } from "@/lib/skill-catalog";
import { runWithTokenUsageContext } from "@/lib/token-usage";

function matchDetail(skill: SkillDefinition): string {
  if (skill.matchedSkillIds?.length) {
    const reasons = (skill.matchReasons ?? [])
      .map((item) => `${item.skillId}: ${item.reason}`)
      .join("；");
    return `已按上下文匹配 Skill：${skill.matchedSkillIds.join(" + ")}${reasons ? `。${reasons}` : ""}`;
  }
  return "已加载本地 Skill 指令；输入内容按当前项目生成。";
}

export async function executeSkill<T>(
  jobId: string,
  stage: string,
  progress: number,
  skillId: Parameters<typeof getCreativeSkill>[0],
  instruction: string,
  input: unknown,
  model: NonNullable<ReturnType<typeof getModelProfile>>,
  selectedSkill?: SkillDefinition,
  requestOptions: { streamTimeoutMs?: number; maxOutputTokens?: number } = {},
): Promise<T> {
  const skill = selectedSkill ?? getCreativeSkill(skillId);
  if (!model.apiKey || !model.model)
    throw new Error("没有启用的文本模型；请先配置并启用服务后再运行。");
  const trace = {
    status: "running" as const,
    stage,
    progress,
    agentName: skill.agent,
    skillId: skill.id,
    toolName: "llm.chat.completions",
    provider: `${model.name} · ${model.model}`,
  };
  setJobProgress(jobId, {
    ...trace,
    message: `调用模型：${skill.name}`,
    detail: matchDetail(skill),
  });
  let lastStreamProgressAt = 0;
  let lastStreamActivityAt = 0;
  let receivedChars = 0;
  const activityIsRecent = () => Date.now() - lastStreamActivityAt < 45_000;
  const progressTimer = setInterval(
    () =>
      setJobProgress(jobId, {
        ...trace,
        message:
          receivedChars || activityIsRecent()
            ? `模型正在处理：${skill.name}`
            : `等待模型首个响应片段：${skill.name}`,
        detail: receivedChars
          ? `已收到约 ${receivedChars.toLocaleString("zh-CN")} 个文本字符，SSE 仍在传输。`
          : activityIsRecent()
            ? "模型流仍有活动，可能正在进行推理；正文尚未开始输出。"
            : "请求已提交，正在等待模型流的首个响应事件。",
      }),
    15_000,
  );
  let result: T;
  try {
    const job = getJob(jobId);
    const billedUserId =
      job?.payload && typeof job.payload.billedUserId === "string"
        ? job.payload.billedUserId
        : null;
    const billed = await runWithTokenUsageContext(
      {
        userId: billedUserId,
        projectId: job?.projectId ?? null,
        jobId,
        provider: model.name,
        model: model.model,
        note: `创作流水线 · ${skill.name}`,
        autoRecord: true,
      },
      () =>
        callAgent<T>(
          skill.agent,
          `${skill.instructions}\n\n本阶段额外要求：${instruction}`,
          input,
          model,
          {
            onProgress: (totalChars) => {
              receivedChars = totalChars;
              lastStreamActivityAt = Date.now();
              const now = Date.now();
              if (now - lastStreamProgressAt < 8_000) return;
              lastStreamProgressAt = now;
              setJobProgress(jobId, {
                ...trace,
                message: `模型正在生成：${skill.name}`,
                detail: `SSE 流式响应已接收约 ${receivedChars.toLocaleString("zh-CN")} 个字符，模型仍在生成。`,
              });
            },
            onActivity: () => {
              lastStreamActivityAt = Date.now();
            },
            onReconnect: ({ attempt, maxAttempts, reason }) =>
              setJobProgress(jobId, {
                ...trace,
                message: `模型连接中断，正在自动重连（${attempt}/${maxAttempts}）`,
                detail: `${reason}；当前请求会重新提交，未完整的流式输出已清空。`,
              }),
            streamTimeoutMs: requestOptions.streamTimeoutMs,
            maxOutputTokens: requestOptions.maxOutputTokens,
          },
        ),
    );
    result = billed.result;
    setJobProgress(jobId, {
      ...trace,
      message: `模型返回：${skill.name}`,
      detail:
        billed.usage.totalTokens > 0
          ? `收到模型输出（token ${billed.usage.totalTokens.toLocaleString("zh-CN")}：提示 ${billed.usage.promptTokens.toLocaleString("zh-CN")} / 补全 ${billed.usage.completionTokens.toLocaleString("zh-CN")}）。`
          : "收到模型输出并进入结构校验。",
    });
  } finally {
    clearInterval(progressTimer);
  }
  return result!;
}

export function matchedPipelineSkill(
  stageId: CreativeSkillId,
  project: { episodeCount: number; direction?: string; genre?: string; tone?: string },
  extra?: Partial<SkillMatchContext>,
): SkillDefinition {
  return resolveMatchedSkill({
    stageId,
    purpose: "pipeline",
    episodeCount: project.episodeCount,
    text: [project.direction, project.genre, project.tone].filter(Boolean).join(" "),
    ...extra,
  });
}
