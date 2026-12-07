import { callAgentWithTools } from "@/lib/agents";
import { directSearchQuery } from "@/lib/creative-chat-intent";
import {
  emptyCreationDraft,
  formatDirectSearchReply,
  isRecord,
} from "@/lib/creative-chat-normalizers";
import { runCreativeTool, type CreativeToolProgressEvent } from "@/lib/creative-tools";
import { saveCreationSession } from "@/lib/database";
import { recordErrorLog } from "@/lib/error-logs";
import { getModelProfile } from "@/lib/model-settings";
import { createBilledEventStream } from "@/lib/billed-event-stream";
import { randomUUID } from "node:crypto";
import "server-only";

import type { CreationContext } from "./creation-context";
type Step = {
  id: string;
  title: string;
  detail: string;
  status: "running" | "completed" | "failed";
  toolName?: string;
};

export function createResearchConversation(
  context: CreationContext,
  billing: { userId?: string | null } = {},
) {
  const {
    sessionId,
    existingSession,
    messagesBeforeCurrentTurn,
    currentDraft,
    currentBrief,
    directSearchCategory,
    message,
  } = context;
  return createBilledEventStream({ userId: billing.userId, note: "创作检索对话" }, async (emit) => {
    const toolStep: Step = {
      id: `search-trending-content-${randomUUID()}`,
      title: "搜索热门选题",
      detail: "正在调用 search_trending_content。",
      status: "running",
      toolName: "search_trending_content",
    };
    const processSteps = new Map<string, Step>([[toolStep.id, toolStep]]);
    const toolLabels: Record<string, string> = {
      web_search: "联网搜索",
      fetch_webpage: "读取网页",
      fetchBaiduRealtimeHotList: "读取百度实时榜",
    };
    const reportTool = (event: CreativeToolProgressEvent) => {
      const step: Step = {
        id: event.id,
        title: toolLabels[event.name] ?? event.name,
        detail: event.detail,
        status: event.action === "started" ? "running" : event.action,
        toolName: event.name,
      };
      processSteps.set(step.id, step);
      emit("tool", event);
    };
    emit("intent", { agentLabel: "选题检索" });
    emit("session", { sessionId });
    saveCreationSession(
      sessionId,
      {
        presetId: existingSession?.presetId,
        currentDraft: isRecord(currentDraft) ? currentDraft : null,
        awaitingConfirmation: false,
      },
      messagesBeforeCurrentTurn,
    );
    emit("tool", {
      id: toolStep.id,
      name: toolStep.toolName,
      action: "started",
      detail: toolStep.detail,
    });
    try {
      const result = await runCreativeTool(
        "search_trending_content",
        { category: directSearchCategory, query: directSearchQuery(message) },
        reportTool,
      );
      const searchData = JSON.parse(result.content) as Record<string, unknown>;
      const noUsableResults = !Array.isArray(searchData.results) || searchData.results.length === 0;
      const formattedSearch = formatDirectSearchReply(searchData);
      let reply = formattedSearch.reply;
      const synthesisStep: Step = {
        id: `research-synthesis-${randomUUID()}`,
        title: "整理可执行选题",
        detail: "正在把去重后的作品证据转成原创短剧方向。",
        status: "running",
        toolName: "creative-research.synthesize",
      };
      processSteps.set(synthesisStep.id, synthesisStep);
      emit("step", synthesisStep);
      if (!noUsableResults) {
        const synthesisModel = getModelProfile("text");
        if (synthesisModel?.apiKey && synthesisModel.model) {
          try {
            const synthesis = await callAgentWithTools<{ reply: string }>(
              "选题策划",
              `你正在处理一次用户明确发起的热门内容检索。根据输入中的公开榜单证据，输出一份可直接用于继续创作的原创短剧选题建议。\n- 先用 2 句说明样本范围、日期和证据边界；不要把第三方榜单说成平台官方数据，也不要声称“爆款已验证”。\n- 给出 3 个互不重复的原创方向，每个包含：暂定片名、主角与目标、核心阻力/代价、前 3 秒画面钩子、60 秒内的动作推进、集尾悬念。\n- 只能把作品标题、题材、排名和指数当作观察证据；剧情、受众和传播原因必须明确标注为“创作推断”，不能伪装成来源事实。不得照搬原作角色、情节或标题。\n- 结尾告诉用户回复编号即可继续，后续对话应复用这次资料，不要再次搜索。只返回 JSON：{"reply":"..."}。`,
              {
                userRequest: message,
                evidence: {
                  category: searchData.categoryLabel,
                  checkedAt: searchData.checkedAt,
                  sampleDates: isRecord(searchData.dramaEvidence)
                    ? searchData.dramaEvidence.sampleDates
                    : [],
                  topics: searchData.topicSignals,
                  works: Array.isArray(searchData.results) ? searchData.results.slice(0, 10) : [],
                  sourceNote: searchData.note,
                },
              },
              synthesisModel,
              {
                tools: [],
                trustedEvidence: formattedSearch.research.results.length > 0,
                onModel: ({ round, action }) => {
                  const next: Step = {
                    ...synthesisStep,
                    detail:
                      action === "started"
                        ? `正在调用文本模型整理第 ${round} 轮选题建议。`
                        : "模型已返回选题建议，正在校验。",
                    status: action === "started" ? "running" : "completed",
                  };
                  processSteps.set(next.id, next);
                  emit("step", next);
                },
                onText: (text) => emit("delta", { text }),
                onResetText: () => emit("delta_reset", {}),
              },
            );
            if (synthesis.reply?.trim()) {
              const sources = formattedSearch.research.results
                .slice(0, 5)
                .map((item, index) => `${item.title} 〔原文${index + 1}〕`)
                .join("；");
              reply = `${synthesis.reply.trim()}${sources ? `\n\n榜单样本：${sources}` : ""}`;
            }
            processSteps.set(synthesisStep.id, {
              ...synthesisStep,
              detail: "已根据去重证据整理 3 个原创方向。",
              status: "completed",
            });
            emit("step", processSteps.get(synthesisStep.id)!);
          } catch (error) {
            const detail = error instanceof Error ? error.message : "选题整理失败";
            processSteps.set(synthesisStep.id, {
              ...synthesisStep,
              detail: `${detail}；已保留可核验的去重榜单摘要。`,
              status: "failed",
            });
            emit("step", processSteps.get(synthesisStep.id)!);
          }
        } else {
          processSteps.set(synthesisStep.id, {
            ...synthesisStep,
            detail: "未配置文本模型，已展示去重后的榜单证据；配置模型后可生成原创方向。",
            status: "failed",
          });
          emit("step", processSteps.get(synthesisStep.id)!);
        }
      } else {
        processSteps.set(synthesisStep.id, {
          ...synthesisStep,
          detail: "没有足够的具体条目，跳过创作推断。",
          status: "failed",
        });
        emit("step", processSteps.get(synthesisStep.id)!);
      }
      const completedStep: Step = {
        ...toolStep,
        detail: result.detail,
        status: noUsableResults ? "failed" : "completed",
      };
      processSteps.set(completedStep.id, completedStep);
      if (noUsableResults)
        recordErrorLog({
          module: "创作对话",
          action: "search-trending-content",
          error: Array.isArray(searchData.errors)
            ? searchData.errors
                .filter((item): item is string => typeof item === "string")
                .join("；") || result.detail
            : result.detail,
        });
      emit("tool", {
        id: completedStep.id,
        name: completedStep.toolName,
        action: noUsableResults ? "failed" : "completed",
        detail: completedStep.detail,
      });
      saveCreationSession(
        sessionId,
        {
          presetId: existingSession?.presetId,
          currentDraft: isRecord(currentDraft) ? currentDraft : null,
          creativeBrief: currentBrief,
          awaitingConfirmation: false,
        },
        [
          ...messagesBeforeCurrentTurn,
          {
            role: "assistant",
            text: reply,
            metadata: {
              processSteps: [...processSteps.values()],
              agentLabel: "选题检索",
              research: formattedSearch.research,
            },
          },
        ],
      );
      emit("result", {
        result: {
          reply,
          draft: emptyCreationDraft(currentDraft),
          readyToCreate: false,
          awaitingConfirmation: false,
          projectCreated: null,
          sessionId,
          agentLabel: "选题检索",
          showPlan: false,
          research: formattedSearch.research,
        },
      });
      emit("done", {});
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "热门选题检索失败。";
      const failedStep: Step = { ...toolStep, detail: messageText, status: "failed" };
      processSteps.set(failedStep.id, failedStep);
      emit("tool", {
        id: failedStep.id,
        name: failedStep.toolName,
        action: "failed",
        detail: messageText,
      });
      const searchLabel =
        directSearchCategory === "novel"
          ? "网络小说"
          : directSearchCategory === "short_drama"
            ? "短剧"
            : directSearchCategory === "news"
              ? "热门新闻"
              : directSearchCategory === "meme"
                ? "网络热梗"
                : directSearchCategory === "news_meme"
                  ? "热门新闻或网络热梗"
                  : "创作话题";
      const reply = `这次没有拿到可用的公开${searchLabel}结果：${messageText}`;
      saveCreationSession(
        sessionId,
        {
          presetId: existingSession?.presetId,
          currentDraft: isRecord(currentDraft) ? currentDraft : null,
          creativeBrief: currentBrief,
          awaitingConfirmation: false,
        },
        [
          ...messagesBeforeCurrentTurn,
          {
            role: "assistant",
            text: reply,
            metadata: { processSteps: [...processSteps.values()], agentLabel: "选题检索" },
          },
        ],
      );
      recordErrorLog({
        module: "创作对话",
        action: "search-trending-content",
        error: messageText,
      });
      emit("result", {
        result: {
          reply,
          draft: emptyCreationDraft(currentDraft),
          readyToCreate: false,
          awaitingConfirmation: false,
          projectCreated: null,
          sessionId,
          agentLabel: "选题检索",
          showPlan: false,
        },
      });
      emit("done", {});
    }
  });
}
